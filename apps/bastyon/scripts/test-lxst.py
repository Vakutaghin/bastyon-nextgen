"""Offline LXST media interoperability lab. No calls, OS audio, sockets or wall-clock timers."""
import os
import threading
from types import SimpleNamespace
from unittest.mock import patch

import numpy as np
import RNS
from RNS.Cryptography.Token import Token
from LXST.Network import Packetizer, LinkSource, SignallingReceiver
from LXST.Primitives.Telephony import Profiles, Signalling


class Channel:
    """In-memory stand-in for an established direct link, with RNS packet packing."""
    type = RNS.Destination.LINK
    mtu = RNS.Reticulum.MTU

    def __init__(self):
        self.hash = os.urandom(16)
        self.token = Token(os.urandom(64))
        self.frames = []
        self.callback = None

    def encrypt(self, data):
        return self.token.encrypt(data)

    def set_packet_callback(self, fn):
        self.callback = fn

    def capture(self, packet):
        packet.pack()
        self.frames.append(packet.raw)
        return True

    def deliver(self, raw):
        packet = RNS.Packet(None, raw)
        packet.unpack()
        assert packet.destination_hash == self.hash
        self.callback(self.token.decrypt(packet.data), packet)


class SilentSink:
    channels = 1

    def __init__(self, rate):
        self.samplerate = rate
        self.samples = 0
        self.peak = 0

    def handle_frame(self, samples, source, decoded):
        assert decoded and np.isfinite(samples).all()
        self.samples += len(samples)
        self.peak = max(self.peak, float(np.max(np.abs(samples))))


def playback(channel, profile, case, speed, delay, jitter, loss, buffer):
    # Virtual clock. The test harness knows frame positions; LXST does not
    # transmit these indices. This is an optimistic playout bound.
    ms = Profiles.get_frame_time(profile)
    sink = SilentSink(Profiles.get_codec(profile).output_samplerate)
    rx = LinkSource(channel, None, sink)
    rx.start()
    try:
        ready = 0
        missed = 0
        latencies = []
        for i, raw in enumerate(channel.frames):
            sent = (i+1)*ms
            ready = max(ready, sent) + len(raw)*8000/speed
            arrival = ready + delay + (jitter if i % 5 == 2 else 0)
            playout = sent + delay + len(channel.frames[0])*8000/speed + buffer*ms
            if (loss and i % loss == 0) or arrival > playout or (case == "cut" and sent > 12000):
                missed += 1
                continue
            channel.deliver(raw)
            latencies.append(playout - i*ms)
        assert sink.samples == len(latencies)*ms*sink.samplerate//1000
        if latencies:
            assert sink.peak > 0
        if case == "clean":
            assert missed == 0
        if case == "cut":
            assert missed == (len(channel.frames)+1)//2
        return round(np.mean(latencies)) if latencies else None, missed
    finally:
        rx.stop()
        channel.set_packet_callback(None)
        assert not rx.should_run


def experiment(profile):
    channel = Channel()
    received = []
    proxy = SimpleNamespace(signalling_received=lambda signals, src: received.extend(signals))
    signals = SignallingReceiver(proxy)
    signals.handle_signalling_from(channel)
    preferred = Signalling.PREFERRED_PROFILE + profile
    signals.signal(preferred, channel)
    channel.deliver(channel.frames.pop())
    assert received == [preferred]
    codec = Profiles.get_codec(profile)
    rate = 48000
    codec.source = SimpleNamespace(samplerate=rate)
    ms = Profiles.get_frame_time(profile)
    count = 24000//ms
    # A precomputed 24 second sine stream replaces the microphone.
    samples = (0.3*np.sin(2*np.pi*220*np.arange(24*rate)/rate)).astype('float32')
    tx = Packetizer(channel)
    tx.source = SimpleNamespace(codec=codec)
    tx.start()
    try:
        for frame in samples.reshape(count, -1, 1):
            tx.handle_frame(codec.encode(frame))
    finally:
        tx.stop()
        assert not tx.should_run
    assert len(channel.frames) == count
    print(Profiles.profile_name(profile), ms, "ms", count, "frames",
          round(sum(map(len, channel.frames))*8/24), "bit/s")
    for case, speed, delay, jitter, loss in [
        ("clean", 64000, 40, 0, 0), ("delay", 64000, 300, 0, 0),
        ("jitter", 64000, 40, 180, 0), ("loss", 64000, 40, 0, 10),
        ("slow", 4800, 40, 0, 0), ("cut", 64000, 40, 0, 0),
    ]:
        results = []
        for buffer in [1, Profiles.get_buffer_frames(profile), 4]:
            latency, missing = playback(channel, profile, case, speed, delay, jitter, loss, buffer)
            results.append((buffer, latency, missing))
        print(case, results)
    assert channel.callback is None


if __name__ == "__main__":
    if not __debug__:
        raise RuntimeError("Enable assertions")
    before = set(threading.enumerate())
    # Only replace the handoff to the network. No transport or audio backend is started.
    with patch.object(RNS.Packet, "send", lambda packet: packet.destination.capture(packet)):
        for profile in [Profiles.BANDWIDTH_ULTRA_LOW, Profiles.BANDWIDTH_VERY_LOW,
                        Profiles.BANDWIDTH_LOW, Profiles.QUALITY_MEDIUM]:
            experiment(profile)
    assert not set(threading.enumerate()).difference(before)
