"""Offline fan-out experiment. Real signed LXMF envelopes, simulated membership and receipts."""
import json
from pathlib import Path
import tempfile

import LXMF
import RNS
from RNS.vendor import umsgpack

GROUP = "01" * 16
KIND = "lab.group/1"


def member():
    return RNS.Destination(RNS.Identity(), RNS.Destination.IN, RNS.Destination.SINGLE,
                           "lxmf", "delivery")


class Batch:
    def __init__(self, author, recipients, epoch, sequence, text):
        self.author = author.hash
        self.epoch = epoch
        self.pending = {}
        self.acked = set()
        self.packed = 0
        fields = {
            LXMF.FIELD_CUSTOM_TYPE: KIND,
            LXMF.FIELD_CUSTOM_DATA: json.dumps(
                [GROUP, epoch, sequence], separators=(",", ":")).encode(),
        }
        for recipient in recipients:
            dest = RNS.Destination(RNS.Identity.recall(recipient.hash), RNS.Destination.OUT,
                                   RNS.Destination.SINGLE, "lxmf", "delivery")
            msg = LXMF.LXMessage(dest, author, text, fields=fields,
                                 desired_method=LXMF.LXMessage.PROPAGATED)
            msg.pack()
            self.packed += len(msg.packed)
            self.pending[recipient.hash] = msg.propagation_packed
        assert len(self.pending) == len(recipients) and author.hash not in self.pending

    def deliver(self, recipient, epoch, roster, seen, ack=True):
        # The sender must check the current roster even on manual retries.
        if epoch != self.epoch or recipient.hash not in roster or self.author not in roster:
            return "cancelled"
        if recipient.hash in self.acked:
            return "confirmed"
        _, (wire,) = umsgpack.unpackb(self.pending[recipient.hash])
        size = LXMF.LXMessage.DESTINATION_LENGTH
        assert wire[:size] == recipient.hash
        packed = wire[:size] + recipient.decrypt(wire[size:])
        incoming = LXMF.LXMessage.unpack_from_bytes(packed)
        assert incoming.signature_validated and incoming.source_hash == self.author
        assert incoming.destination_hash == recipient.hash
        assert incoming.fields[LXMF.FIELD_CUSTOM_TYPE] == KIND
        group, version, seq = json.loads(incoming.fields[LXMF.FIELD_CUSTOM_DATA])
        assert group == GROUP and version == epoch
        ident = (recipient.hash, group, version, incoming.source_hash, seq)
        if ack:
            self.acked.add(recipient.hash)
        if ident in seen:
            return "duplicate"
        seen.add(ident)
        return "received"


def simulate():
    members = [member() for _ in range(32)]
    a, b, c, d, new_b = members[:5]
    seen = set()
    roster = {a.hash, b.hash, c.hash}
    first = Batch(a, [b, c], 1, 1, "first")
    assert first.deliver(b, 1, roster, seen) == "received"
    assert first.acked == {b.hash}
    assert first.deliver(b, 1, roster, seen) == "confirmed"
    assert first.deliver(c, 1, roster, seen, ack=False) == "received"
    assert first.deliver(c, 1, roster, seen) == "duplicate"
    assert len(seen) == 2 and len(first.acked) == 2

    # Add d without backfill. Then revoke c and replace b's identity before retry.
    roster.add(d.hash)
    assert first.deliver(d, 2, roster, seen) == "cancelled"
    second = Batch(a, [b, c, d], 2, 2, "second")
    assert second.deliver(d, 2, roster, seen) == "received"
    roster = {a.hash, new_b.hash, d.hash}
    for old in [b, c]:
        assert second.deliver(old, 3, roster, seen) == "cancelled"
    third = Batch(a, [new_b, d], 3, 3, "third")
    assert set(third.pending) == {new_b.hash, d.hash}
    assert third.deliver(new_b, 3, roster, seen) == "received"
    assert third.deliver(d, 3, roster, seen) == "received"

    print("participants,text_bytes,copies,packed_bytes,propagated_bytes")
    for n in (3, 8, 16, 32):
        roster = {m.hash for m in members[:n]}
        for seq, length in enumerate((64, 512), 1):
            batch = Batch(a, members[1:n], 4, seq, "я" * (length // 2))
            for peer in members[1:n]:
                assert batch.deliver(peer, 4, roster, set()) == "received"
            print(n, length, len(batch.pending), batch.packed,
                  sum(map(len, batch.pending.values())), sep=",")


if __name__ == "__main__":
    if not __debug__:
        raise RuntimeError("Run with assertions enabled")
    with tempfile.TemporaryDirectory(prefix="lxmf-groups-") as folder:
        Path(folder, "config").write_text(
            "[reticulum]\nshare_instance = No\nenable_transport = No\n[interfaces]\n")
        rns = RNS.Reticulum(configdir=folder)
        assert not RNS.Transport.interfaces
        simulate()
        RNS.Reticulum.exit_handler()
