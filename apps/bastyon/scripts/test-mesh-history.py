"""Run history (default) or two browser clients (--pair) against a local-only Synapse."""
import json
import os
from pathlib import Path
import socket
import subprocess
import sys
import tempfile
import time
import urllib.request


def run(directory, pair=False):
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    config = {
        "server_name": "matrix.pocketnet.app" if pair else "mesh.test",
        "report_stats": False,
        "listeners": [{"port": port, "bind_addresses": ["127.0.0.1"], "type": "http",
                       "resources": [{"names": ["client"]}]}],
        "database": {"name": "sqlite3", "args": {"database": "lab.db"}},
        "enable_registration": True,
        "enable_registration_without_verification": True,
        "trusted_key_servers": [],
        "federation_domain_whitelist": [],
        "url_preview_enabled": False,
        "signing_key_path": "lab.signing.key",
        "media_store_path": "media",
    }
    if pair:
        # Both users register and log in again on the same loopback address.
        config["rc_login"] = {"address": {"per_second": 1, "burst_count": 12}}
    (directory / "lab.yaml").write_text(json.dumps(config))
    command = [sys.executable, "-m", "synapse.app.homeserver", "-c", "lab.yaml"]
    subprocess.run(command + ["--generate-keys"], cwd=directory, check=True)
    with (directory / "server.log").open("w") as log:
        server = subprocess.Popen(command, cwd=directory, stdout=log, stderr=log)
        try:
            opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
            for _ in range(150):
                if server.poll() is not None:
                    raise RuntimeError("Synapse failed to start")
                try:
                    with opener.open(f"http://127.0.0.1:{port}/_matrix/client/versions", timeout=1):
                        break
                except OSError:
                    time.sleep(0.1)
            else:
                raise TimeoutError("Synapse startup")
            if pair:
                with socket.socket() as sock:
                    sock.bind(("127.0.0.1", 0))
                    vite = str(sock.getsockname()[1])
                subprocess.run(
                    ["pnpm", "--filter", "bst", "exec", "playwright", "test",
                     "--reporter=line", "--workers=1", "--project=chromium",
                     "--output", str(directory / "pw"), "e2e/mesh-pair.live.spec.ts"],
                    env={**os.environ, "VITE_PORT": vite, "E2E_MESH_LAB": "1",
                         "E2E_SYNAPSE_URL": f"http://127.0.0.1:{vite}",
                         "MATRIX_PROXY_TARGET": f"http://127.0.0.1:{port}"},
                    cwd=Path(__file__).resolve().parents[3], check=True, timeout=360,
                )
                return
            subprocess.run(
                ["pnpm", "--filter", "bst", "exec", "vitest", "run",
                 "src/mesh/testing/history.test.ts"],
                env={**os.environ, "MESH_SYNAPSE_PORT": str(port), "NO_PROXY": "127.0.0.1"},
                cwd=Path(__file__).resolve().parents[3], check=True, timeout=90,
            )
        finally:
            server.terminate()
            try:
                server.wait(timeout=8)
            except subprocess.TimeoutExpired:
                server.kill()
                server.wait()


if __name__ == "__main__":
    with tempfile.TemporaryDirectory(prefix="mesh-history-") as tmp:
        run(Path(tmp), "--pair" in sys.argv)
