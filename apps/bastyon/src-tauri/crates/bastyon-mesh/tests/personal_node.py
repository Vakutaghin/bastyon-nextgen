"""Loopback lab. python personal_node.py /path/to/bastyon-mesh (RNS 1.5.4, LXMF 1.1.1)."""
from contextlib import contextmanager
import json
from pathlib import Path
import socket
import sys
from tempfile import TemporaryDirectory
import time

from delivery import Process
from hubs import LOCAL, exchange, until


@contextmanager
def node(root, *, listen=False, **settings):
    port = 0
    if listen:
        with socket.socket() as sock:
            sock.bind((LOCAL, 0))
            port = sock.getsockname()[1]
    script = Path(__file__).with_name("personal_peer.py")
    with Process(sys.executable, script, root, json.dumps(dict(listen=port, **settings))) as peer:
        ready = peer.wait(lambda m: "ready" in m)["ready"]
        assert ready["binds"] == ([port] if port else [])
        assert ready["transport"] == settings.get("transport", False)
        assert bool(ready["pn"]) == settings.get("storage", False)
        peer.port, peer.pn, peer.info = port, ready["pn"], ready
        yield peer
        peer.send(cmd="quit")
    assert peer.proc.returncode == 0
    if port:
        with socket.socket() as sock:
            assert sock.connect_ex((LOCAL, port)) != 0


@contextmanager
def client(binary, folder, seed, peer, use_pn=False):
    with Process(binary) as module:
        options = dict(identity=list(range(seed, seed + 64)), displayName="Lab",
                       interfaces=[dict(kind="tcp", host=LOCAL, port=peer.port)],
                       propagationNode=peer.pn if use_pn else None)
        module.address = module.command("rns_start", dict(options=options, base_dir=str(folder), sink=1))["address"]
        module.wait(lambda m: m.get("ev", {}).get("online"))
        if use_pn:
            peer.command("announce")
            module.wait(lambda m: m.get("ev", {}).get("dest") == peer.pn)
        module.command("rns_announce")
        yield module
        module.command("rns_stop")


def snapshot(peer, count):
    until(lambda: len(peer.command("files")) == count)
    files = {key: Path(name) for key, name in peer.command("files").items()}
    assert len(files) == count
    for path in files.values():
        assert path.is_file() and not path.stat().st_mode & 0o077
    return files


def send(sender, dest, label):
    options = dict(to=dest, content=label, title="", method="propagated")
    reply = sender.command("rns_send", options)
    event = sender.wait(lambda m: m.get("ev", {}).get("id") == reply["id"]
                        and m["ev"].get("state") in ("sent", "failed"))["ev"]
    assert event["state"] == "sent"
    return reply["id"]


def sync(client, request, expected):
    client.command("rns_sync_confirmed", request)
    event = client.wait(lambda m: m.get("ev", {}).get("request") == request
                        and m["ev"]["state"] in ("done", "failed"))["ev"]
    if expected is None:
        assert event["state"] == "failed" and event["reason"] == "rns_sync_refused"
    else:
        assert event["state"] == "done" and event["received"] == expected


def cold_exchange(sender, receiver):
    # Several announcements at startup can exceed the 12 s warm-path window in hubs.py.
    start = time.monotonic()
    time.sleep(1.1)
    sender.command("rns_announce")
    receiver.command("rns_announce")
    for src, dst in [(sender, receiver), (receiver, sender)]:
        while not any(p["dest"] == dst.address for p in src.command("rns_paths")):
            assert time.monotonic() - start < 60, "No path with preselected PN"
            time.sleep(0.1)
    print("Cold start with PN, both paths in", round(time.monotonic() - start, 1), "seconds")
    exchange(sender, receiver, sender.address, receiver.address, "Transport + PN")


def check(binary, root):
    with node(root / "default"):
        pass
    with node(root / "no-listener", transport=True, storage=True) as closed:
        snapshot(closed, 0)
    with node(root / "relay", listen=True, transport=True) as relay:
        with client(binary, root / "left", 0, relay) as left, client(binary, root / "right", 64, relay) as right:
            exchange(left, right, left.address, right.address, "Transport only")
        assert not list((root / "relay").rglob("messagestore"))
    print("Default off, relay only, port released")

    with node(root / "a", listen=True, transport=True, storage=True) as a:
        with client(binary, root / "sender", 0, a, use_pn=True) as sender:
            with client(binary, root / "receiver", 64, a, use_pn=True) as receiver:
                address = receiver.address
                cold_exchange(sender, receiver)
                snapshot(a, 0)
            # Only the sender remains online. A has no local delivery identity.
            first = send(sender, address, "offline one")
            original = snapshot(a, 1)
            key, path = next(iter(original.items()))
            sealed = path.read_bytes()
            assert b"offline one" not in sealed
            print("Stored", path.stat().st_size, "bytes, allocated", path.stat().st_blocks * 512)
            with node(root / "b", listen=True, storage=True, upstream=a.port) as b:
                rx, tx = b.command("traffic")
                b.command("announce")
                a.command("replicate", b.pn)
                copy = snapshot(b, 1)[key]
                assert copy.read_bytes() == path.read_bytes()
                b_id = b.pn
                after_rx, after_tx = b.command("traffic")
                assert after_rx - rx >= len(sealed) and after_tx > tx
                print("Identical replica, upstream RX/TX bytes", after_rx - rx, after_tx - tx)

            with node(root / "b", listen=True, storage=True) as b:
                assert b.pn == b_id and snapshot(b, 1)[key] == copy
                with client(binary, root / "receiver", 64, b, use_pn=True) as receiver:
                    assert receiver.address == address
                    sync(receiver, 1, None)
                    assert snapshot(b, 1)[key] == copy
                    with client(binary, root / "other", 128, b, use_pn=True) as other:
                        b.command("allow", other.address)
                        sync(other, 1, 0)
                        assert snapshot(b, 1)[key] == copy
                        assert not any(p["dest"] == address for p in other.command("rns_paths"))
                        assert not any(p["dest"] == other.address for p in receiver.command("rns_paths"))
                    b.command("allow", address)
                    sync(receiver, 2, 1)
                    message = receiver.wait(lambda m: m.get("ev", {}).get("receipt") == key)["ev"]
                    assert message["content"] == "offline one" and message["id"] == first
                    history = root / "test-history"
                    history.write_text(json.dumps(message))
                    assert json.loads(history.read_text()) == message
                    receiver.command("rns_stored", key)
                    assert snapshot(b, 1)[key] == copy
                    sync(receiver, 3, 0)
                    snapshot(b, 0)
                    assert not copy.exists() and snapshot(a, 1) == original
                    print("Isolated PN restart, deny, allow, confirmed local purge only")

            a.command("age", [key, 30 * 86400 - 60])
            snapshot(a, 1)
            a.command("age", [key, 30 * 86400 + 60])
            snapshot(a, 0)
            assert not list(path.parent.iterdir())
            a.command("limit", 1)
            send(sender, address, "over quota")
            full = next(iter(snapshot(a, 1).values()))
            second = full.read_bytes()
            assert len(second) > 1
            a.command("clean")
            snapshot(a, 0)
            assert not full.exists()
            print("30-day TTL and stock PN overflow reproduced: sent, then evicted")

    quota_check(binary, root, sealed, second, key)


def quota_check(binary, root, sealed, second, key):
    folder = root / "limited"
    store = folder / "lxmf" / "messagestore"
    with node(folder, listen=True, inbox=True) as sink:
        with node(root / "writer", upstream=sink.port, upload=sink.info["destination"]) as sender:
            sink.command("announce")
            assert sender.command("put", sealed.hex()) == "denied"
            sink.command("writer", sender.info["writer"])
            assert sender.command("put", "00") == "invalid"
            sink.command("fault", True)
            assert sender.command("put", sealed.hex()) == "full"
            assert not list(store.iterdir())
            sink.command("fault", False)
            assert sender.command("put", sealed.hex()) == "stored"
            assert sender.command("put", sealed.hex()) == "duplicate"
            assert sender.command("put", second.hex()) == "full"
            sink.command("writer", None)
            assert sender.command("put", sealed.hex()) == "denied"
            saved, = store.iterdir()
            assert saved.read_bytes() == sealed and saved.stat().st_blocks * 512 <= sink.info["limit"]
            print("Experimental RNS sender: denied, invalid, ENOSPC, stored, duplicate, full, revoked")
    # Stop the experimental writer before starting the reference reader.
    with node(folder, listen=True, storage=True) as reader:
        assert snapshot(reader, 1)[key] == saved
        with client(binary, root / "receiver", 64, reader, use_pn=True) as receiver:
            reader.command("allow", receiver.address)
            sync(receiver, 4, 1)
            message = receiver.wait(lambda m: m.get("ev", {}).get("receipt") == key)["ev"]
            assert message["content"] == "offline one"
            print("Previously accepted message still readable after overflow")


if __name__ == "__main__":
    if not __debug__:
        raise RuntimeError("Assertions required")
    with TemporaryDirectory() as tmp:
        check(sys.argv[1], Path(tmp))
