"""Loopback RNS. Run before/after/limits <bastyon-mesh> or android <nomad_memory> <emulator-serial>."""

import base64
import re
import socket
import subprocess
import sys
import time
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Thread
from uuid import uuid4

from delivery import PEER, Process
from RNS.vendor import umsgpack


def adb(*args, **kwargs):
    assert re.fullmatch(r"emulator-\d+", sys.argv[3])
    return subprocess.run(["adb", "-s", sys.argv[3], *args], check=True, **kwargs)


def android(port, peer, node, mode):
    base = "/data/local/tmp/bstNomad" + uuid4().hex
    sock = "tcp:" + str(port)
    adb("shell", "mkdir", base)
    try:
        adb("push", sys.argv[2], base + "/measure")
        adb("reverse", "--no-rebind", sock, sock)

        def announce():
            for i in range(4):
                time.sleep(1.6)
                if peer.proc.poll() is not None:
                    return
                peer.send(announce=True)

        try:
            Thread(target=announce, daemon=True).start()
            adb(
                "shell",
                f"cd {base} && chmod 700 measure && ./measure 127.0.0.1 {port} {node} {mode}",
                timeout=320,
            )
        finally:
            adb("reverse", "--remove", sock)
    finally:
        adb("shell", "rm", "-r", base)


def launch(m, port, root, peer, node):
    opts = {
        "identity": list(range(64)),
        "displayName": "test",
        "interfaces": [{"kind": "tcp", "host": "127.0.0.1", "port": port}],
    }
    res = m.command(
        "rns_start", {"options": opts, "base_dir": str(root / "client"), "sink": 1}
    )
    m.wait(lambda a: a.get("ev", {}).get("online"))
    peer.send(announce=True)
    m.wait(lambda a: a.get("ev", {}).get("dest") == node)
    return {
        "op": "download",
        "owner": res["identityHash"],
        "token": "sample",
        "node": node,
        "path": "/file/big.bin",
    }


def fixture(path, size):
    with path.open("wb") as out:
        while size:
            n = min(1000000, size)
            out.write((bytes(range(250)) * 4000)[:n])
            size -= n


def limits(root, port, peer, node, path):
    maximum = 64 * 1024 * 1024 - len(umsgpack.packb({"name": b"big.bin"})) - 3
    parts = lambda: list(root.rglob(".nomad-*.part"))
    with Process(sys.argv[2]) as m:
        args = launch(m, port, root, peer, node)
        for stop in ["cancel", "kill"]:
            m.send(id=80, cmd="rns_nomad", args=args)
            m.wait(lambda a: a.get("ev", {}).get("received", 0) > 100)
            assert parts()
            if stop == "kill":
                m.proc.kill()
                m.proc.wait()
            else:
                m.command("rns_nomad", dict(args, op="cancel"))
                assert m.wait(lambda a: a.get("id") == 80)["ok"]["kind"] == "cancelled"
                assert not parts()
            print(stop, flush=True)
    with Process(sys.argv[2]) as m:
        args = launch(m, port, root, peer, node)
        assert not parts()
        for delta in [-1, 0, 1, -maximum + 4096]:
            size = maximum + delta
            fixture(path, size)
            m.send(id=81, cmd="rns_nomad", args=args)
            while True:
                out = m.queue.get(timeout=100)
                if out.get("id") == 81:
                    break
            if delta > 0:
                assert "err" in out, out
            else:
                assert "ok" in out, out
                result = Path(out["ok"]["path"])
                assert result.read_bytes() == path.read_bytes()
                result.unlink()
            assert not parts()
            print("size verified", size, out.get("err", "ok"), flush=True)


def run(mode):
    with TemporaryDirectory() as tmp:
        root = Path(tmp)
        with socket.socket() as s:
            s.bind(("127.0.0.1", 0))
            port = s.getsockname()[1]
        with Process(sys.executable, PEER, root / "peer", str(port), "--node") as peer:
            node = peer.wait(lambda a: "ready" in a)["node"]
            path = root / "peer/files/big.bin"
            fixture(path, 50_000_000)
            if sys.argv[1] == "android":
                return android(port, peer, node, mode)
            if mode == "limits":
                return limits(root, port, peer, node, path)
            with Process(sys.argv[2]) as m:
                args = launch(m, port, root, peer, node)
                if mode == "before":
                    args = {"node": node, "path": "/file/big.bin"}
                peak = 0

                def measure():
                    nonlocal peak
                    while m.proc.poll() is None:
                        v = subprocess.run(
                            ["ps", "-o", "rss=", "-p", str(m.proc.pid)],
                            capture_output=True,
                            check=False,
                            text=True,
                        ).stdout.strip()
                        if v:
                            peak = max(peak, int(v))
                        time.sleep(0.1)

                Thread(target=measure, daemon=True).start()
                start = time.monotonic()
                m.send(
                    id=42,
                    cmd="rns_nomad" if mode == "after" else "rns_download",
                    args=args,
                )
                while True:
                    out = m.queue.get(timeout=90)
                    if out.get("id") == 42:
                        assert "ok" in out, out.get("err")
                        got = out["ok"]
                        result = (
                            Path(got["path"]).read_bytes()
                            if mode == "after"
                            else base64.b64decode(got["data"])
                        )
                        assert result == path.read_bytes()
                        print(mode, peak, time.monotonic() - start, flush=True)
                        break


if __name__ == "__main__":
    for mode in ["before", "after"] if sys.argv[1] == "android" else [sys.argv[1]]:
        run(mode)
