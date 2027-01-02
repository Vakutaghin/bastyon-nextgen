"""Loopback and a virtual RNode. Run with Python RNS, LXMF and pyserial on Unix."""
from pathlib import Path
import socket
import sys
from tempfile import TemporaryDirectory

from delivery import Process, PEER
from lxmf_discovery import wait_for


def visible(peer, address):
    peer.send(seen=address)
    return peer.wait(lambda m: "seen" in m)["seen"]


def dual(binary, root):
    with Process(sys.executable, PEER, root / "radio", "0", "--silent", "--kiss") as radio, \
            Process(binary) as rust, socket.socket() as reservation:
        serial = radio.wait(lambda m: "port" in m)["port"]
        radio.address = radio.wait(lambda m: "ready" in m)["ready"]
        # The relay is unreachable until we have seen the first announcement on radio.
        reservation.bind(("127.0.0.1", 0))
        port = reservation.getsockname()[1]
        options = dict(identity=list(range(64)), displayName="Lab", interfaces=[
            dict(kind="rnode", port=serial, frequency=868000000, bandwidth=125000,
                 spreadingFactor=8, codingRate=5, txPower=7),
            dict(kind="tcp", host="127.0.0.1", port=port),
        ])
        address = rust.command("rns_start", dict(options=options, base_dir=str(root / "rust"), sink=1))["address"]
        wait_for(lambda: visible(radio, address), "no initial LXMF announcement on radio")
        print("Radio saw the first announcement")
        reservation.close()
        with Process(sys.executable, PEER, root / "tcp", str(port), "--silent") as tcp:
            tcp.address = tcp.wait(lambda m: "ready" in m)["ready"]
            rust.wait(lambda m: m.get("ev", {}).get("online") and str(port) in m["ev"]["name"])
            print("TCP connected later")
            wait_for(lambda: visible(tcp, address), "late TCP interface missed announcement", 42)
            print("TCP saw an automatic announcement")
            for peer in (radio, tcp):
                peer.send(forget_path=address)
                assert peer.wait(lambda m: "forgotten" in m)["forgotten"]
            for peer in (radio, tcp):
                peer.send(path=address)
            for peer in (radio, tcp):
                wait_for(lambda: visible(peer, address), "missing interface-specific path reply", 12)
            print("Both requests for the same address answered")
            for peer in (radio, tcp):
                peer.send(announce=True)
            for peer, label in [(radio, "radio"), (tcp, "tcp")]:
                wait_for(lambda: any(p["dest"] == peer.address for p in rust.command("rns_paths")),
                         f"no path to {label} peer", 600)
                peer.send(send=address, text=label, method="opportunistic")
                event = rust.wait(lambda m: m.get("ev", {}).get("content") == label)["ev"]
                assert event["signature"] == "verified"
                rust.command("rns_send", dict(to=peer.address, content=label, title="", method="opportunistic"))
                msg = peer.wait(lambda m: "message" in m)["message"]
                assert msg["content"] == label and msg["signature"]
                print(f"Verified signed messages both ways over {label}")
        rust.command("rns_stop")


if __name__ == "__main__":
    if not __debug__:
        raise RuntimeError("Assertions required")
    with TemporaryDirectory() as directory:
        dual(sys.argv[1], Path(directory))
