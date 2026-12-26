"""Local interop, run like delivery.py with Python RNS 1.5.4 and LXMF 1.1.1."""
from pathlib import Path
from shutil import copyfile
import socket
import sys
from tempfile import TemporaryDirectory

from delivery import PEER, Process


def receiver(folder, *flags):
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    mode = () if "--legacy" in flags else ("--strict",)
    return Process(sys.executable, PEER, folder, str(port), "--pn", *mode, *flags), port


def connect(module, peer, port, folder):
    ready = peer.wait(lambda m: "ready" in m)
    options = dict(identity=list(range(64)), displayName="Sender",
                   interfaces=[dict(kind="tcp", host="127.0.0.1", port=port)],
                   propagationNode=ready["pn"])
    address = module.command("rns_start", dict(options=options, base_dir=str(folder), sink=1))["address"]
    module.wait(lambda m: m.get("ev", {}).get("online"))
    peer.send(announce=True)
    module.command("rns_announce")
    for dest in (ready["pn"], ready["ready"]):
        module.wait(lambda m: m.get("ev", {}).get("dest") == dest)
    peer.wait(lambda m: m.get("announce", {}).get("dest") == address)
    return ready["ready"]


def check(binary, root):
    profile = root / "receiver"
    peer, port = receiver(profile, "--defer")
    with peer, Process(binary) as module:
        to = connect(module, peer, port, root / "sender")
        for method in ("direct", "opportunistic", "propagated"):
            module.command("rns_send", dict(to=to, content=method, title="", method=method))
            if method != "propagated":
                msg = peer.wait(lambda m: m.get("message", {}).get("content") == method)["message"]
                assert msg["signature"] is True
                print(method, "passed", flush=True)
        pending = peer.wait(lambda m: "deferred" in m)["deferred"]
        module.command("rns_stop")

    # Same identity but no previous private ratchets. Retain the envelope.
    other = root / "other"
    other.mkdir()
    copyfile(profile / "identity", other / "identity")
    peer, _ = receiver(other)
    with peer:
        assert peer.wait(lambda m: "ready" in m)["ready"] == to
        peer.send(resume_delivery=pending)
        assert peer.wait(lambda m: "opened" in m)["opened"] is False
        print("Independent profile cannot acknowledge old envelope", flush=True)

    # Startup announce rotates once. A second rotation evicts the oldest key.
    peer, port = receiver(profile)
    with peer, Process(binary) as module:
        assert connect(module, peer, port, root / "sender") == to
        peer.send(resume_delivery=pending)
        assert peer.wait(lambda m: "opened" in m)["opened"], "late envelope failed after rotation"
        msg = peer.wait(lambda m: m.get("message", {}).get("content") == "propagated")["message"]
        assert msg["signature"] is True
        print("Restart and previous key passed", flush=True)
        peer.send(rotate=True)
        assert peer.wait(lambda m: "retained" in m)["retained"] == 2
        # Re-open the same test envelope even though it was already processed.
        peer.send(resume_delivery=pending)
        assert not peer.wait(lambda m: "opened" in m)["opened"]
        print("Expired key refused", flush=True)
        module.command("rns_stop")

    peer, port = receiver(root / "legacy", "--legacy")
    with peer, Process(binary) as module:
        legacy = connect(module, peer, port, root / "sender")
        module.command("rns_send", dict(to=legacy, content="legacy", title="", method="propagated"))
        msg = peer.wait(lambda m: m.get("message", {}).get("content") == "legacy")["message"]
        assert msg["signature"] is True
        print("Legacy receiver passed", flush=True)
        module.command("rns_stop")


if __name__ == "__main__":
    if not __debug__:
        raise RuntimeError("Run without -O to enable assertions")
    with TemporaryDirectory() as directory:
        check(sys.argv[1], Path(directory))
