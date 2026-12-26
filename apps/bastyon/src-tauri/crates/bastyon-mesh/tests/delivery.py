"""Local protocol check: python delivery.py <bastyon-mesh> [pre-receipt bastyon-mesh]."""
import json
from pathlib import Path
from queue import Queue
import socket
import subprocess
import sys
from tempfile import TemporaryDirectory
from threading import Thread
import time

PEER = Path(__file__).resolve().parents[2] / "bastyon-rns/tests/peer.py"


class Process:
    def __init__(self, *args):
        self.proc = subprocess.Popen(args, stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)
        self.queue = Queue()
        self.pending = []
        self.serial = 0
        Thread(target=self.read, daemon=True).start()

    def read(self):
        for line in self.proc.stdout:
            try:
                self.queue.put(json.loads(line))
            except json.JSONDecodeError:
                continue
        self.queue.put(None)

    def send(self, **data):
        self.proc.stdin.write(json.dumps(data) + "\n")
        self.proc.stdin.flush()

    def wait(self, match):
        deadline = time.monotonic() + 45
        while True:
            for index, item in enumerate(self.pending):
                if match(item):
                    return self.pending.pop(index)
            item = self.queue.get(timeout=max(0, deadline - time.monotonic()))
            assert item is not None, "process exited before reply"
            self.pending.append(item)

    def command(self, name, args=None, error=None):
        self.serial += 1
        self.send(id=self.serial, cmd=name, args=args)
        reply = self.wait(lambda item: item.get("id") == self.serial)
        if error:
            assert reply["err"].split(":")[0] == error, name
        else:
            assert "ok" in reply, name
            return reply["ok"]

    def interrupt_receipt(self, receipt):
        # Terminate during a partial frame, before a valid command can be decoded.
        self.proc.stdin.write('{"id":99,"cmd":"rns_stored","args":"' + receipt[:32])
        self.proc.stdin.flush()
        self.proc.kill()
        self.proc.wait()

    def __enter__(self):
        return self

    def __exit__(self, *_):
        self.proc.stdin.close()
        try:
            self.proc.wait(timeout=6)
        except subprocess.TimeoutExpired:
            self.proc.kill()
            self.proc.wait()
        self.proc.stdout.close()


def check_legacy(old):
    with Process(old) as legacy:
        assert legacy.wait(lambda m: "hello" in m)["hello"]["protocol"] == 1
        legacy.command("rns_sync_confirmed", 1, "unknown_command")
        legacy.command("rns_stored", "ab" * 32, "unknown_command")
        legacy.command("rns_status")
        legacy.interrupt_receipt("ab" * 32)
        print("Legacy module rejected both commands", flush=True)


def check(current, root):
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    with Process(sys.executable, PEER, root / "peer", str(port), "--pn") as peer:
        ready = peer.wait(lambda m: "ready" in m)
        relay = ready["pn"]
        options = dict(identity=list(range(64)), displayName="Test",
                       interfaces=[dict(kind="tcp", host="127.0.0.1", port=port)],
                       propagationNode=relay)

        def start(module, profile="node"):
            assert module.wait(lambda m: "hello" in m)["hello"]["protocol"] == 1
            settings = dict(options, displayName=profile if profile != "node" else "Test")
            args = dict(options=settings, base_dir=str(root / profile), sink=1)
            address = module.command("rns_start", args)["address"]
            module.wait(lambda m: m.get("ev", {}).get("online"))
            peer.send(announce=True)
            # Repeat after the first automatic announcement. RNS compares
            # path timestamps at whole-second resolution on a quick switch.
            if profile != "node":
                time.sleep(1.05)
            module.command("rns_announce")
            module.wait(lambda m: m.get("ev", {}).get("dest") == relay)
            module.wait(lambda m: m.get("ev", {}).get("dest") == ready["ready"])
            return address

        def count(expected):
            peer.send(pn_count=True)
            assert peer.wait(lambda m: "pn_count" in m)["pn_count"] == expected

        def sync(module, request, received, refused=False):
            module.command("rns_sync_confirmed", request)
            event = module.wait(lambda m: m.get("ev", {}).get("request") == request
                                and m["ev"]["state"] in ("done", "failed"))["ev"]
            assert event["state"] == ("failed" if refused else "done")
            assert event["received"] == received
            if refused:
                assert event["reason"] == "rns_sync_refused"

        with Process(current) as module:
            module.command("rns_unsupported", None, "unknown_command")
            module.command("rns_stored", "ab" * 32, "rns_not_running")
            module.command("rns_sync_confirmed", 1, "rns_not_running")
            address = start(module)
            peer.send(store_for=address, text="Test")
            receipt = peer.wait(lambda m: "stored" in m)["stored"]
            peer.send(refuse_sync=True)
            peer.wait(lambda m: m.get("refuse_sync") is True)
            sync(module, 2, 0, refused=True)
            count(1)
            print("Refusal retained one copy", flush=True)
            peer.send(refuse_sync=False)
            peer.wait(lambda m: m.get("refuse_sync") is False)
            sync(module, 3, 1)
            module.wait(lambda m: m.get("ev", {}).get("receipt") == receipt)
            peer.send(drop_tcp=True)
            assert peer.wait(lambda m: "dropped" in m)["dropped"] == 1
            module.wait(lambda m: m.get("ev", {}).get("online") is False)
            count(1)
            module.wait(lambda m: m.get("ev", {}).get("online") is True)
            print("TCP disconnect and reconnect retained one copy", flush=True)
            module.command("rns_stored", "bad", "bad_address")
            count(1)
            module.interrupt_receipt(receipt)
        count(1)
        with Process(current) as module:
            assert start(module) == address
            sync(module, 4, 1)
            module.wait(lambda m: m.get("ev", {}).get("receipt") == receipt)
            count(1)
            module.command("rns_stored", receipt)
            count(1)
            sync(module, 5, 0)
            count(0)
            module.command("rns_stop")
            print("Interrupted receipt, restart, replay, confirmation and purge passed")
        # Same identity, separate processes and storage. No receipt on A before
        # stopping. Starting B must not require a copy of A's local state.
        with Process(current) as first, Process(current) as second:
            assert start(first, "first") == address
            peer.wait(lambda m: m.get("announce", {}).get("name") == "first"
                      and m["announce"]["dest"] == address)
            peer.send(store_for=address, text="Profile switch")
            receipt = peer.wait(lambda m: "stored" in m)["stored"]
            sync(first, 6, 1)
            packet = first.wait(lambda m: m.get("ev", {}).get("receipt") == receipt)["ev"]
            assert packet["content"] == "Profile switch"
            first.command("rns_stop")
            first.command("rns_stored", receipt, "rns_not_running")
            count(1)
            assert start(second, "second") == address
            peer.wait(lambda m: m.get("announce", {}).get("name") == "second"
                      and m["announce"]["dest"] == address)
            sync(second, 7, 1)
            replay = second.wait(lambda m: m.get("ev", {}).get("receipt") == receipt)["ev"]
            assert replay["id"] == packet["id"] and replay["content"] == packet["content"]
            count(1)
            history = root / "second" / "test-history.json"
            history.write_text(json.dumps(replay))
            assert json.loads(history.read_text()) == replay
            second.command("rns_stored", receipt)
            count(1)
            sync(second, 8, 0)
            count(0)
            second.command("rns_stop")
            print("Profile switch: same address and packet, one copy until confirmed sync")
        peer.send(quit=True)


if __name__ == "__main__":
    if not __debug__:
        raise RuntimeError("Run without -O to enable assertions")
    with TemporaryDirectory() as directory:
        if len(sys.argv) > 2:
            check_legacy(sys.argv[2])
        check(sys.argv[1], Path(directory))
