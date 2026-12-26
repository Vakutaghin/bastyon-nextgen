"""Time two simultaneous clients on one loopback relay, with and without PN."""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
from threading import Barrier
import time

from delivery import Process
from hubs import LOCAL
from personal_node import node, snapshot


def measure(binary, root, use_pn, broadcast, loss):
    with node(root / "relay", listen=True, transport=True, storage=True,
              drop_first_response=loss) as relay, \
            Process(binary) as left, Process(binary) as right, ThreadPoolExecutor(2) as pool:
        barrier = Barrier(2, timeout=20)

        def start(client, seed):
            opts = dict(identity=list(range(seed, seed + 64)), displayName="Test",
                        interfaces=[dict(kind="tcp", host=LOCAL, port=relay.port)],
                        propagationNode=relay.pn if use_pn else None)
            client.wait(lambda m: "hello" in m)
            barrier.wait()
            client.started = time.monotonic()
            client.address = client.command("rns_start", dict(
                options=opts, base_dir=str(root / str(seed)), sink=1))["address"]
            client.wait(lambda m: m.get("ev", {}).get("online"))
            client.online = time.monotonic()

        list(pool.map(start, (left, right), (0, 64)))
        zero = min(left.started, right.started)
        online = round(max(left.online, right.online) - zero, 3)
        # Do not serialize path discovery behind the PN announcement or a
        # manual retry. The clients advertise automatically on interface up.
        if broadcast:
            relay.command("announce")
        paths, pn_paths = {}, {}
        while len(paths) < 2:
            for name, src, dst in (("A", left, right), ("B", right, left)):
                known = {p["dest"] for p in src.command("rns_paths")}
                elapsed = round(time.monotonic() - zero, 3)
                if relay.pn in known:
                    pn_paths.setdefault(name, elapsed)
                if dst.address in known:
                    paths.setdefault(name, elapsed)
            if len(paths) < 2:
                assert elapsed < 60, ("no bidirectional path", use_pn, broadcast, paths, pn_paths)
                time.sleep(0.05)
        for src, dst in ((left, right), (right, left)):
            reply = src.command("rns_send", dict(to=dst.address, content="Первое", title="",
                                                 method="opportunistic"))
            ev = dst.wait(lambda m: m.get("ev", {}).get("id") == reply["id"])["ev"]
            assert ev["signature"] == "verified" and ev["content"] == "Первое"
        received = round(time.monotonic() - zero, 3)
        # Observe propagation node discovery independently of the first send.
        while use_pn and len(pn_paths) < 2:
            for name, client in (("A", left), ("B", right)):
                if name not in pn_paths and any(p["dest"] == relay.pn for p in client.command("rns_paths")):
                    pn_paths[name] = round(time.monotonic() - zero, 3)
            assert time.monotonic() - zero < 20, ("missing propagation node", pn_paths)
            if len(pn_paths) < 2:
                time.sleep(0.05)
        print("selected", use_pn, "broadcast", broadcast, "loss", loss, "online (s)", online,
              "PN (s)", pn_paths, "peer (s)", paths, "both received (s)", received, flush=True)
        snapshot(relay, 0)
        if broadcast:
            for client in (left, right):
                client.wait(lambda m: m.get("ev", {}).get("dest") == relay.pn)
        # Leave room for a slow local host, but catch the 15 s ingress hold.
        assert max(paths.values()) - online < 12, "slow peer discovery on loopback"
        if use_pn:
            assert max(pn_paths.values()) - online < 12, "slow propagation node discovery"
        if loss:
            assert max(pn_paths.values()) - online >= 2.5, "expected one delayed response"
        for client in (left, right):
            client.command("rns_stop")


def upgrade(current, previous, root):
    """Open a disposable profile with the 0.48.0 module, upgrade, then reopen."""
    address = None
    for binary, codec in ((previous, False), (current, True), (previous, False)):
        with Process(binary) as module:
            assert module.wait(lambda m: "hello" in m)["hello"]["protocol"] == 1
            opts = dict(identity=list(range(64)), displayName="Lab", interfaces=[])
            started = module.command("rns_start", dict(options=opts, base_dir=str(root), sink=1))
            assert started.get("codec2", False) is codec
            address = address or started["address"]
            assert started["address"] == address
            assert module.command("rns_status")["running"]
            assert not module.command("rns_paths")
            module.command("rns_stop")
            assert not module.command("rns_status")["running"]
    print("Same profile reopened by previous, current and previous modules", flush=True)


if __name__ == "__main__":
    if not __debug__:
        raise RuntimeError("Assertions required")
    if len(sys.argv) > 2:
        with TemporaryDirectory() as directory:
            upgrade(sys.argv[1], sys.argv[2], Path(directory))
    for selected, broadcast, loss in ((False, False, False), (True, False, False),
                                      (True, True, False), (True, False, True)):
        with TemporaryDirectory() as directory:
            measure(sys.argv[1], Path(directory), selected, broadcast, loss)
