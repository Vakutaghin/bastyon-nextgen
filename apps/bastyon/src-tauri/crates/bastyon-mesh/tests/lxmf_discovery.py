"""Loopback only: RNS 1.6.2, LXMF 1.1.1. python lxmf_discovery.py <bastyon-mesh>."""
from pathlib import Path
import socket
import sys
import time
from tempfile import TemporaryDirectory

from delivery import Process, PEER
from personal_node import client, node


def wait_for(check, what, timeout=120):
    deadline = time.monotonic() + timeout
    while not check():
        assert time.monotonic() < deadline, what
        time.sleep(0.2)


def reference(binary, root):
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    with Process(sys.executable, PEER, root / "python", str(port), "--silent") as peer:
        peer.port = port
        dest = peer.wait(lambda m: "ready" in m)["ready"]
        with client(binary, root / "a", 0, peer) as rust:
            def known():
                peer.send(seen=rust.address)
                return peer.wait(lambda m: "seen" in m)["seen"]

            def route():
                return any(p["dest"] == dest for p in rust.command("rns_paths"))

            assert not route()
            rust.command("rns_request_path", dict(to=dest))
            wait_for(known, "Python rejected the LXMF announcement")
            event = peer.wait(lambda m: m.get("announce", {}).get("dest") == rust.address)
            assert event["announce"]["name"] == "Lab"
            print("Python heard the Bastyon announcement")
            # Python may need minutes to prepare its first public stamp on macOS.
            wait_for(route, "no path response from Python", 600)
            print("Bastyon found the silent Python destination")
            time.sleep(2.1)
            peer.send(forget_path=rust.address)
            assert peer.wait(lambda m: "forgotten" in m)["forgotten"]
            peer.send(path=rust.address)
            wait_for(known, "no Bastyon response to the Python path request", 10)
            print("Python path request answered")
            rust.command("rns_send", dict(to=dest, content="forward", title="", method="direct"))
            msg = peer.wait(lambda m: "message" in m)["message"]
            assert msg["content"] == "forward" and msg["signature"]
            peer.send(send=rust.address, text="back", method="direct", image=["png", "AQID"])
            reply = rust.wait(lambda m: m.get("ev", {}).get("content") == "back")["ev"]
            assert reply["signature"] == "verified" and reply["attachments"][0]["data"] == "AQID"
            print("Signed direct messages in both directions, including an attachment")
        # The reference stamp is now warm. Lose only the first response for
        # a fresh receiver, then send by address from another fresh client.
        peer.send(drop_next_path=True)
        with client(binary, root / "late", 64, peer) as rust:
            peer.wait(lambda m: m.get("announce", {}).get("dest") == rust.address)
            assert not any(p["dest"] == dest for p in rust.command("rns_paths"))
            peer.send(send=rust.address, text="early", method="opportunistic")
            peer.wait(lambda m: m.get("dropped"))
            event = rust.wait(lambda m: m.get("ev", {}).get("content") == "early")["ev"]
            assert event["signature"] == "verified"
            print("First message verified after losing the first path response")
        with client(binary, root / "b", 128, peer) as rust:
            peer.wait(lambda m: m.get("announce", {}).get("dest") == rust.address)
            assert not any(p["dest"] == dest for p in rust.command("rns_paths"))
            rust.command("rns_send", dict(to=dest, content="address", title="", method="direct"))
            msg = peer.wait(lambda m: "message" in m)["message"]
            assert msg["content"] == "address" and msg["signature"]
            print("Direct delivery by address without a prior announcement")


def relay(binary, root):
    with node(root / "relay", listen=True, transport=True) as hub, \
            client(binary, root / "a", 0, hub) as a, client(binary, root / "b", 64, hub) as b:
        for src, dst in [(a, b), (b, a)]:
            wait_for(lambda: any(p["dest"] == dst.address for p in src.command("rns_paths")),
                     "no path through transport")
            msg = src.command("rns_send", dict(to=dst.address, content="hello", title="", method="direct"))
            ev = dst.wait(lambda m: m.get("ev", {}).get("id") == msg["id"])["ev"]
            assert ev["signature"] == "verified" and ev["content"] == "hello"
        print("Bastyon to Bastyon through a local Reticulum transport, both directions")


if __name__ == "__main__":
    if not __debug__:
        raise RuntimeError("Assertions required")
    with TemporaryDirectory() as directory:
        reference(sys.argv[1], Path(directory))
    with TemporaryDirectory() as directory:
        relay(sys.argv[1], Path(directory))
