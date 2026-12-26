"""Opt-in RNS experiment, NOT a standard LXMF endpoint. Single writer, short packets only."""
import errno
import os
from pathlib import Path
import tempfile
import threading
import time

from LXMF import LXStamper
import RNS

from hubs import until

ROUTE = "/lab/put"


class Inbox:
    def __init__(self, root):
        self.folder = root / "lxmf" / "messagestore"
        self.folder.mkdir(parents=True, exist_ok=True)
        self.block = os.statvfs(self.folder).f_frsize
        self.limit = self.block
        self.lock = threading.Lock()
        self.allowed = None
        self.fail_write = False
        self.dest = RNS.Destination(RNS.Identity(), RNS.Destination.IN, RNS.Destination.SINGLE,
                                    "lab", "quota")
        # Explicit denial is part of the test response. Check identity before touching storage.
        self.dest.register_request_handler(ROUTE, self.put, allow=RNS.Destination.ALLOW_ALL)

    def put(self, path, data, request_id, remote, requested_at):
        if remote is None or remote.hash != self.allowed:
            return "denied"
        if not isinstance(data, bytes) or len(data) > 320:
            return "invalid"
        key, _, cost, _ = LXStamper.validate_pn_stamp(data, 13)
        if key is None:
            return "invalid"
        with self.lock:
            try:
                return self.store(key.hex(), data, cost)
            except OSError as error:
                return "full" if error.errno in (errno.ENOSPC, errno.EDQUOT) else "io_error"

    def store(self, key, data, cost):
        used = 0
        for entry in self.folder.iterdir():
            if entry.name.startswith(key + "_"):
                return "duplicate" if entry.read_bytes() == data else "conflict"
            used += max(self.block, entry.stat().st_blocks * 512)
        reserved = ((len(data) + self.block - 1) // self.block) * self.block
        if used + reserved > self.limit:
            return "full"
        # Use the LXMF 1.1.1 on-disk format so a fresh, isolated PN can reindex the result.
        with tempfile.NamedTemporaryFile(dir=self.folder, delete=False) as output:
            temp = Path(output.name)
            try:
                output.write(data)
                output.flush()
                if self.fail_write:
                    raise OSError(errno.ENOSPC, "lab fault")
                os.fsync(output.fileno())
                if used + os.fstat(output.fileno()).st_blocks * 512 > self.limit:
                    return "full"
                temp.rename(self.folder / f"{key}_{time.time()}_{cost}")
            finally:
                temp.unlink(missing_ok=True)
        return "stored"


class Uploader:
    def __init__(self, dest):
        self.identity = RNS.Identity()
        self.dest = dest
        self.link = None

    def send(self, data):
        if not self.link:
            until(lambda: RNS.Transport.has_path(self.dest))
            remote = RNS.Identity.recall(self.dest)
            target = RNS.Destination(remote, RNS.Destination.OUT, RNS.Destination.SINGLE, "lab", "quota")
            assert target.hash == self.dest
            self.link = RNS.Link(target)
            until(lambda: self.link.status == RNS.Link.ACTIVE)
            self.link.identify(self.identity)
        receipt = self.link.request(ROUTE, data, timeout=8)
        until(lambda: receipt.get_response() is not None)
        return receipt.get_response()
