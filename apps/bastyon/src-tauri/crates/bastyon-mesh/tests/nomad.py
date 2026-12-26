"""Python RNS 1.5.4 or 1.6.2, rrcd 0.3.2 and two Rust clients on loopback only."""

import base64
import json
import socket
import sys
import time
from pathlib import Path
from tempfile import TemporaryDirectory

from delivery import Process


def wait_for(fn, timeout=15):
    until = time.monotonic() + timeout
    while time.monotonic() < until:
        result = fn()
        if result:
            return result
        time.sleep(0.15)
    raise AssertionError("timeout")


def server(root, port):
    import RNS
    from rrcd.config import HubRuntimeConfig
    from rrcd.service import HubService

    (root / "config").write_text(f"""[reticulum]
  share_instance = No
[stamps]
  destination_value = 5
  destination_cost = 23.5
[logging]
  loglevel = 1
[interfaces]
  [[loopback]]
    type = TCPServerInterface
    enabled = yes
    listen_ip = 127.0.0.1
    listen_port = {port}
""")
    RNS.Identity().to_file(str(root / "rrc"))
    hub = HubService(
        HubRuntimeConfig(configdir=str(root), identity_path=str(root / "rrc"))
    )
    hub.start()
    users = [RNS.Identity(), RNS.Identity()]

    def respond(**kw):
        print(json.dumps(kw), flush=True)

    respond(hub=hub.destination.hexhash, users=[u.hexhash for u in users])
    for line in sys.stdin:
        req = json.loads(line)
        if "disconnect" in req:
            for active in list(hub.session_manager.sessions):
                active.teardown()
            respond(closed=True)
            continue
        if "announce" in req:
            hub._announce_once()
            continue
        dest = bytes.fromhex(req["node"])
        identity = wait_for(lambda dest=dest: RNS.Identity.recall(dest), timeout=40)
        link = RNS.Link(
            RNS.Destination(
                identity,
                RNS.Destination.OUT,
                RNS.Destination.SINGLE,
                "nomadnetwork",
                "node",
            )
        )
        wait_for(lambda link=link: link.status == RNS.Link.ACTIVE)
        if "user" in req:
            link.identify(users[req["user"]])
            time.sleep(0.1)

        def answer(receipt):
            value = receipt.response
            if hasattr(value, "read"):
                value = value.read()
            respond(result=value.decode() if value is not None else None)

        r = link.request(
            req["path"], data=req.get("data"), timeout=6, response_callback=answer
        )
        wait_for(lambda r=r: r.get_status() in (r.READY, r.FAILED))
        assert r.get_status() == r.READY
        time.sleep(0.1)
        link.teardown()


def client(m, root, port, n):
    opts = {
        "identity": list(range(n, n + 64)),
        "displayName": "lab",
        "interfaces": [{"kind": "tcp", "host": "127.0.0.1", "port": port}],
    }
    start = m.command(
        "rns_start", {"options": opts, "base_dir": str(root / str(n)), "sink": 1}
    )
    m.wait(lambda item: item.get("ev", {}).get("online"))

    def command(op, **kwargs):
        return m.command(
            "rns_nomad", dict(owner=start["identityHash"], op=op, **kwargs)
        )

    return command


def check(root, port, binary):
    with (
        Process(sys.executable, __file__, "server", root, str(port)) as peer,
        Process(binary) as a,
        Process(binary) as b,
    ):
        ready = peer.wait(lambda item: "hub" in item)
        alice = client(a, root, port, 1)
        bob = client(b, root, port, 2)

        def read(path="/page/index.mu", **kwargs):
            peer.send(path=path, node=site, **kwargs)
            return peer.wait(lambda item: "result" in item)["result"]

        def publish(allow):
            assets = [
                {"path": p, "data": base64.b64encode(b"blob").decode()}
                for p in ["/file/demo.bin", "/media/demo.png"]
            ]
            return alice(
                "publish",
                name="Example",
                page=">Lab",
                assets=assets,
                allow=allow,
                board=True,
            )["address"]

        assert not alice("site")["active"]
        site = publish([])
        assert "Lab" in read()
        assert read("/file/demo.bin") == "blob"
        assert read("/media", data={"path": "/media/demo.png", "key": None}) == "blob"
        assert "test" in read(data={"field_post": "test"})
        assert "test" in read()
        alice("clearBoard")
        assert "test" not in read()
        publish(ready["users"][:1])
        assert "Lab" in read(user=0)
        assert "Not Allowed" in read(user=1)
        assert "Not Allowed" in read()
        publish(ready["users"][1:])
        assert "Not Allowed" in read(user=0)
        assert "blob" == read("/file/demo.bin", user=1)
        assert not alice("unpublish")["active"]
        print("site, file, media, board, ACL and revoke passed", flush=True)
        hub = ready["hub"]
        peer.send(announce=True)
        time.sleep(1)

        def event(call, kind, text=None):
            def poll():
                events = call("poll", hub=hub)["events"]
                return any(
                    e["kind"] == kind and (text is None or e["body"] == text)
                    for e in events
                )

            wait_for(poll)

        for call, nick in [(alice, "Alice"), (bob, "Bob")]:
            call("connect", hub=hub, nick=nick)
            call("send", hub=hub, room="lab", kind=10, nick=nick)
            event(call, 11)
        alice("send", hub=hub, room="lab", kind=20, text="hello @Bob")
        event(bob, 20, "hello @Bob")
        bob("send", hub=hub, room="lab", kind=20, text="/who lab")
        event(bob, 21)
        bob("send", hub=hub, room="lab", kind=12)
        event(alice, 13)
        alice("send", hub=hub, room="lab", kind=20, text="/mode lab +k sandbox")
        time.sleep(0.4)
        bob("send", hub=hub, room="lab", kind=10, text="wrong")
        event(bob, 40, "bad key (+k)")
        bob("send", hub=hub, room="lab", kind=10, text="sandbox")
        event(bob, 11)
        peer.send(disconnect=True)
        peer.wait(lambda msg: msg.get("closed"))
        time.sleep(0.5)
        for call in (alice, bob):
            call("connect", hub=hub, nick="Again")
            call("send", hub=hub, room="lab", kind=10, text="sandbox")
            event(call, 11)
        for call in (alice, bob):
            call("disconnect", hub=hub)
        print("real rrcd handshake, join, message, who and leave passed", flush=True)
        # Stop with a live publication and verify both account change and restart.
        assert publish([]) == site
        a.command("rns_stop")
        other = client(a, root, port, 3)
        assert not other("site")["active"]
        assert other("site")["address"] != site
        a.command("rns_nomad", {"op": "site", "owner": "00" * 16}, "rns_not_running")
        a.command("rns_stop")
        assert not client(a, root, port, 1)("site")["active"]
        print("change of identity, stale command and restart passed", flush=True)


if __name__ == "__main__":
    if sys.argv[1] == "server":
        server(Path(sys.argv[2]), int(sys.argv[3]))
    else:
        with TemporaryDirectory() as directory:
            with socket.socket() as sock:
                sock.bind(("127.0.0.1", 0))
                port = sock.getsockname()[1]
            check(Path(directory), port, sys.argv[1])
