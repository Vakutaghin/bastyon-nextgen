"""Local fixture for python_ifac. Two PTYs stand in for a radio link."""
import os
from pathlib import Path
import select
from threading import Thread
import tty
from unittest.mock import patch

import RNS
from RNS.Utilities import rnsd


class BleKiss:
    """Test model of the T-HaLow README. No assumption about real GATT UUIDs."""
    def __init__(self):
        self.bond = None
        self.until = 0
        self.disconnect()

    def disconnect(self):
        self.subscribed = False
        self.buffers = {}

    def discover(self, phone, now):
        return now < self.until or self.bond == phone

    def connect(self, phone, now, paired=False, accepted=True, subscribe=True):
        self.disconnect()
        if not self.discover(phone, now):
            return "hidden"
        if not paired or self.bond != phone:
            if now >= self.until or not accepted:
                return "pairing"
            self.bond = phone
            self.until = 0
        self.subscribed = subscribe
        return "ready" if subscribe else "gatt"

    def receive(self, fd, chunk):
        if not self.subscribed:
            return []
        data = self.buffers.get(fd, b"")
        if not data and b"\xc0" not in chunk:
            return []
        frames = (data + chunk).split(b"\xc0")
        self.buffers[fd] = b"\xc0" + frames.pop()
        return [frame for frame in frames[1:] if frame]


def checked_pair():
    ble = BleKiss()
    assert ble.connect("A", 0) == "hidden"
    ble.until = 35
    assert ble.connect("A", 1, accepted=False) == "pairing"
    assert ble.connect("A", 2, subscribe=False) == "gatt"
    assert not ble.receive(1, b"\xc0\x00test\xc0")
    assert ble.connect("A", 40, paired=True) == "ready"
    assert not ble.receive(1, b"\xc0\x00old\xdb")
    ble.disconnect()
    assert ble.connect("A", 42) == "pairing"
    assert ble.connect("A", 43, paired=True) == "ready"
    assert ble.receive(1, b"\xdc\xc0\x00a\xc0\xc0\x00b\xc0") == [b"\x00a", b"\x00b"]
    ble.until = 50 + 35
    assert ble.connect("B", 51) == "ready"
    assert not ble.discover("A", 90)
    return ble


def bridge(radio, tnc, ble):
    while True:
        for fd in select.select([radio, tnc], [], [])[0]:
            for frame in ble.receive(fd, os.read(fd, 17)):
                if fd == radio and frame == b"\x08\x73":
                    os.write(radio, b"\xc0\x50\x01\x4a\xc0\xc0\x08\x46\xc0")
                if frame.startswith(b"\x00"):
                    target = tnc if fd == radio else radio
                    packet = b"\xc0" + frame + b"\xc0"
                    # Simulated BLE notifications. Never forward modem controls.
                    for offset in range(0, len(packet), 17):
                        os.write(target, packet[offset:offset + 17])


def start_daemon(directory, kiss, ifac):
    config = Path(directory) / "config"
    text = config.read_text()
    if kiss:
        radio, rs = os.openpty()
        tnc, py = os.openpty()
        tty.setraw(rs)
        tty.setraw(py)
        Thread(target=bridge, args=(radio, tnc, checked_pair()), daemon=True).start()
        text = text.split("[interfaces]")[0] + f"""[interfaces]
  [[Virtual TNC]]
    type = KISSInterface
    enabled = yes
    port = {os.ttyname(py)}
    speed = 115200
"""
        print('{"port":"' + os.ttyname(rs) + '"}', flush=True)
    if ifac:
        text += "    networkname = lab\n    passphrase = fixture\n"
    config.write_text(text)
    # Use rnsd's own initialisation. Replace its interactive shell with peer.py.
    with patch("code.interact"):
        rnsd.program_setup(directory, interactive=True)
    assert any(getattr(i, "ifac_identity", None) for i in RNS.Transport.interfaces) == ifac
    return RNS.Reticulum.get_instance()
