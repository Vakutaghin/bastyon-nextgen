"""Run with meshtastic==2.7.11 and a cached Docker image."""
from contextlib import ExitStack
import os
from pathlib import Path
import subprocess
import time
import uuid

from meshtastic.protobuf.config_pb2 import Config
from meshtastic.tcp_interface import TCPInterface

IMAGE = "meshtastic/meshtasticd:2.7.26-alpine"
APP = Path(__file__).resolve().parents[1]
TEST = "src/mesh/meshtastic/meshtasticd.live.test.ts"


def docker(*args):
    return subprocess.check_output(["docker", *args], text=True).strip()


def radio(stack, network, index):
    # The daemon exits on a simulated reboot. Keep its filesystem across
    # reboots but discard it with the container at the end of this test.
    container = docker(
        "run", "--pull=never", "--rm", "-d", "--network", network,
        "-p", "127.0.0.1::4403", IMAGE, "sh", "-c",
        f"while true; do meshtasticd -d /tmp/mt -h 02:11:22:33:44:0{index}; sleep 1; done",
    )
    stack.callback(docker, "stop", "-t", "2", container)
    host, port = docker("port", container, "4403/tcp").split(":")
    if host != "127.0.0.1":
        raise RuntimeError("Expected a loopback port")
    return int(port)


def configure(port):
    with TCPInterface(hostname="127.0.0.1", portNumber=port, timeout=15) as client:
        node = client.localNode
        node.beginSettingsTransaction()
        node.localConfig.network.enabled_protocols = 1  # UDP multicast
        node.writeConfig("network")
        node.localConfig.lora.region = Config.LoRaConfig.RegionCode.RU
        node.writeConfig("lora")
        node.commitSettingsTransaction()
        time.sleep(1)


def main():
    if not (APP / TEST).is_file():
        raise SystemExit(f"Missing test: {APP / TEST}")
    with ExitStack() as stack:
        network = docker("network", "create", "bst-mesh-" + uuid.uuid4().hex)
        stack.callback(docker, "network", "rm", network)
        ports = [radio(stack, network, i) for i in (1, 2)]
        time.sleep(4)
        for port in ports:
            configure(port)
        time.sleep(15)  # Firmware schedules reboot seven seconds after commit.
        peers = ",".join(f"127.0.0.1:{p}" for p in ports)
        subprocess.run(["pnpm", "exec", "vitest", "run", TEST],
                       cwd=APP, env=dict(os.environ, MESHTASTICD=peers), check=True)


if __name__ == "__main__":
    main()
