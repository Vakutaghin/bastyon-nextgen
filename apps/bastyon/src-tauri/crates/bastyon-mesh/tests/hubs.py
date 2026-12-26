"""Loopback-only experiment. python hubs.py /path/to/bastyon-mesh.

Two test TCP forwarders, SOCKS5 with remote DNS, two independent Rust nodes.
No public proxy, external name resolution or real Tor required.
"""
from contextlib import contextmanager, ExitStack
from pathlib import Path
from queue import Empty
import select
import socket
from socketserver import BaseRequestHandler, ThreadingTCPServer
import sys
from tempfile import TemporaryDirectory
from threading import Thread
import time

from delivery import Process

LOCAL = "127.0.0.1"


def exactly(sock, n):
    data = bytearray()
    while len(data) < n:
        part = sock.recv(n - len(data))
        if not part:
            raise EOFError()
        data.extend(part)
    return bytes(data)


def dial(port):
    sock = socket.socket()
    try:
        sock.settimeout(2)
        sock.connect((LOCAL, port))
        return sock
    except BaseException:
        sock.close()
        raise


def tunnel(proxy, host):
    # Only the proxy gets the host. No getaddrinfo and no direct retry.
    stream = dial(proxy)
    try:
        stream.sendall(b"\x05\x01\x00")
        if exactly(stream, 2) != b"\x05\x00":
            raise ConnectionError("SOCKS method")
        name = host.encode("ascii")
        stream.sendall(b"\x05\x01\x00\x03" + bytes([len(name)]) + name + (4242).to_bytes(2))
        if exactly(stream, 4) != b"\x05\x00\x00\x01":
            raise ConnectionError("SOCKS refused")
        exactly(stream, 6)
        return stream
    except BaseException:
        stream.close()
        raise


class Link(BaseRequestHandler):
    def handle(self):
        s = self.server
        client = self.request
        client.settimeout(2)
        try:
            if s.role == "proxy":
                assert exactly(client, 3) == b"\x05\x01\x00"
                client.sendall(b"\x05\x00")
                assert exactly(client, 4) == b"\x05\x01\x00\x03"
                name = exactly(client, exactly(client, 1)[0]).decode("ascii")
                assert int.from_bytes(exactly(client, 2)) == 4242
                s.names.append(name)
                if name not in s.routes or s.refuse:
                    client.sendall(b"\x05\x04\x00\x01" + bytes(6))
                    return
                upstream = dial(s.routes[name])
                client.sendall(b"\x05\x00\x00\x01" + bytes(6))
            elif s.role == "adapter":
                upstream = tunnel(s.target, s.host)
            else:
                upstream = dial(s.target)
            with upstream:
                s.connections += 1
                s.clients.add(client)
                try:
                    while True:
                        for src in select.select([client, upstream], [], [], 1)[0]:
                            data = src.recv(8192)
                            if not data:
                                return
                            dst = upstream if src is client else client
                            # Deliberately fragment the HDLC stream.
                            for index in range(0, len(data), 19 if s.role == "hub" else 8192):
                                dst.sendall(data[index:index + (19 if s.role == "hub" else 8192)])
                finally:
                    s.clients.remove(client)
        except (OSError, EOFError):
            pass


@contextmanager
def link(role, target=None, host=None):
    with ThreadingTCPServer((LOCAL, 0), Link) as s:
        s.port = s.server_address[1]
        s.role, s.target, s.host = role, target, host
        s.names, s.routes, s.clients, s.connections, s.refuse = [], {}, set(), 0, False
        thread = Thread(target=s.serve_forever, args=(0.05,), daemon=True)
        thread.start()
        try:
            yield s
        finally:
            s.shutdown()
            for peer in s.clients.copy():
                peer.close()
            thread.join()


def until(predicate):
    deadline = time.monotonic() + 12
    while not predicate():
        assert time.monotonic() < deadline, "timeout"
        time.sleep(.05)


def start(module, folder, seed, interfaces):
    opts = dict(identity=list(range(seed, seed+64)), interfaces=interfaces, displayName="Lab")
    return module.command("rns_start", dict(options=opts, base_dir=str(folder), sink=1))["address"]


def status(module):
    return module.command("rns_status")["interfaces"]


def exchange(a, b, first, second, label):
    # RNS compares path timestamps at whole-second resolution.
    time.sleep(1.1)
    for node in [a, b]:
        node.command("rns_announce")
    for src, dst, addr in [(a, b, second), (b, a, first)]:
        until(lambda: any(p["dest"] == addr for p in src.command("rns_paths")))
        reply = src.command("rns_send", dict(to=addr, content=label, title="", method="opportunistic"))
        packet = dst.wait(lambda m: m.get("ev", {}).get("content") == label)["ev"]
        assert packet["signature"] == "verified"
        assert packet["id"] == reply["id"]
        try:
            while True:
                dst.pending.append(dst.queue.get(timeout=.2))
        except Empty:
            pass
        assert not any(m.get("ev", {}).get("id") == packet["id"] and
                       m["ev"]["kind"] == "message" for m in dst.pending)
    print(label, "signed LXMF both ways")


def check(binary, root):
    with ExitStack() as stack:
        client, server = [stack.enter_context(Process(binary)) for _ in range(2)]
        with socket.socket() as sock:
            sock.bind((LOCAL, 0))
            port = sock.getsockname()[1]
        endpoint = dict(kind="server", host=LOCAL, port=port)
        second = start(server, root / "server", 64, [endpoint])
        assert status(server)[0]["started"] and not status(server)[0]["online"]
        start(client, root / "busy", 0, [endpoint])
        assert not status(client)[0]["started"]
        client.command("rns_stop")
        hubs = [stack.enter_context(link("hub", port)) for _ in range(2)]
        proxy = stack.enter_context(link("proxy"))
        proxy.routes = dict(zip(["one.invalid", "two.invalid"], [h.port for h in hubs]))
        adapters = [stack.enter_context(link("adapter", proxy.port, name)) for name in proxy.routes]
        attempts = []

        def audit(event, args):
            if event in ("socket.getaddrinfo", "socket.gethostbyname", "socket.sendto"):
                attempts.append(event)
                raise AssertionError(event)
            if event == "socket.connect":
                attempts.append(args[1])
                assert args[1][0] == LOCAL
        sys.addaudithook(audit)
        direct = dict(kind="modem", host=LOCAL, port=hubs[0].port)
        first = start(client, root / "direct", 0, [direct])
        exchange(client, server, first, second, "Local TCP, multicast off")
        client.command("rns_stop")
        until(lambda: not hubs[0].clients)
        assert not proxy.names

        proxied = [dict(kind="tcp", host=LOCAL, port=a.port) for a in adapters]
        assert start(client, root / "socks", 0, proxied) == first
        until(lambda: all(h.clients for h in hubs))
        assert sorted(proxy.names) == sorted(proxy.routes)
        exchange(client, server, first, second, "SOCKS5")
        for n, hub in enumerate(hubs):
            count = hub.connections
            peer, = hub.clients
            peer.sendall(b"\x7e\x01\x7d")
            peer.shutdown(socket.SHUT_RDWR)
            until(lambda: sum(i["online"] for i in status(client)) == 1)
            assert hubs[1-n].clients
            exchange(client, server, first, second, f"Lost path {n}")
            until(lambda: hub.connections > count and all(i["online"] for i in status(client)))
        exchange(client, server, first, second, "Both restored")
        proxy.refuse = True
        for sock in proxy.clients.copy():
            sock.shutdown(socket.SHUT_RDWR)
        until(lambda: not any(i["online"] for i in status(client)))
        until(lambda: not any(h.clients for h in hubs))
        count = sum(h.connections for h in hubs)
        attempts.clear()
        before = len(proxy.names)
        until(lambda: len(proxy.names) >= before + 2)
        assert sum(h.connections for h in hubs) == count
        assert set(attempts) == {(LOCAL, proxy.port)}
        client.command("rns_stop")
        before = len(proxy.names)
        time.sleep(5.4)
        assert len(proxy.names) == before
        with socket.socket() as closed:
            closed.bind((LOCAL, 0))
            try:
                tunnel(closed.getsockname()[1], "one.invalid")
                raise AssertionError("unexpected fallback")
            except (ConnectionRefusedError, TimeoutError):
                pass
        print("Refusal, proxy down, stopped retries passed")
        start(client, root / "again", 0, [direct])
        exchange(client, server, first, second, "Direct again")
        assert len(proxy.names) == before
        server.command("rns_stop")
        until(lambda: not hubs[0].clients)
        with socket.socket() as probe:
            assert probe.connect_ex((LOCAL, port)) != 0
        client.command("rns_stop")
        print("Port and clients closed")


if __name__ == "__main__":
    if not __debug__:
        raise RuntimeError("Assertions required")
    with TemporaryDirectory() as tmp:
        check(sys.argv[1], Path(tmp))
