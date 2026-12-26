"""One isolated RNS process for personal_node.py. Only temporary test profiles."""
import json
import os
from pathlib import Path
import sys
import time

import LXMF
import RNS
import RNS.vendor.umsgpack as msgpack

from hubs import LOCAL, until
from personal_quota import Inbox, Uploader


def start(root, transport, listen, upstream):
    config = f"""[reticulum]
  enable_transport = {'Yes' if transport else 'No'}
  share_instance = No
  panic_on_interface_error = Yes
[logging]
  loglevel = 1
[interfaces]
"""
    if listen:
        config += f"""  [[local]]
    type = TCPServerInterface
    enabled = yes
    listen_ip = {LOCAL}
    listen_port = {listen}
"""
    if upstream:
        config += f"""  [[upstream]]
    type = TCPClientInterface
    enabled = yes
    target_host = {LOCAL}
    target_port = {upstream}
"""
    root.mkdir(exist_ok=True)
    (root / "config").write_text(config)
    binds = []

    def audit(event, args):
        if event in ("socket.bind", "socket.connect", "socket.sendto"):
            if args[-1][0] != LOCAL:
                raise RuntimeError("Loopback only")
            if event == "socket.bind":
                binds.append(args[-1][1])

    sys.addaudithook(audit)
    instance = RNS.Reticulum(configdir=str(root))
    assert instance.rpc_listener is None
    assert RNS.Reticulum.transport_enabled() == transport
    assert binds == ([listen] if listen else [])
    return binds


def replicate(router, dest):
    until(lambda: RNS.Transport.has_path(dest) and RNS.Identity.recall_app_data(dest))
    info = msgpack.unpackb(RNS.Identity.recall_app_data(dest))
    assert info[2]
    router.peer(dest, info[1], info[3], info[4], *info[5], info[6])
    peer = router.peers[dest]
    router.flush_peer_distribution_queue()
    for key in router.propagation_entries:
        peer.queue_unhandled_message(key)
    peer.process_queues()
    assert peer.unhandled_message_count == len(router.propagation_entries) > 0
    assert peer.generate_peering_key()
    peer.sync()


def age(router, key, seconds):
    # Exercise the upstream cleaner without changing the machine clock.
    entry = router.propagation_entries[key]
    timestamp = time.time() - seconds
    old = Path(entry[1])
    new = old.with_name(f"{key.hex()}_{timestamp}_{entry[6]}")
    old.rename(new)
    entry[1:3] = [str(new), timestamp]
    router.clean_message_store()


def serve(root, transport=False, storage=False, listen=0, upstream=0, inbox=False, upload=None, drop_first_response=False):
    os.umask(0o077)
    binds = start(root, transport, listen, upstream)
    ready = dict(transport=transport, binds=binds, pn=None)
    assert sum((storage, inbox, bool(upload))) <= 1
    if inbox:
        quota = Inbox(root)
        ready.update(destination=quota.dest.hash.hex(), limit=quota.limit)
    if upload:
        sender = Uploader(bytes.fromhex(upload))
        ready.update(writer=sender.identity.hash.hex())
    if storage:
        path = str(root / "identity")
        identity = RNS.Identity.from_file(path) if os.path.exists(path) else RNS.Identity()
        identity.to_file(path)
        router = LXMF.LXMRouter(identity=identity, storagepath=str(root), autopeer=False,
                                propagation_cost=13, propagation_cost_flexibility=0, peering_cost=13)
        router.set_authentication(required=True)
        router.enable_propagation()
        ready["pn"] = router.propagation_destination.hash.hex()
        if drop_first_response:
            # Lose one reply on the relay, without modifying either client.
            destination = router.propagation_destination
            announce = destination.announce
            def drop_once(*args, **kwargs):
                if kwargs.get("path_response"):
                    destination.announce = announce
                    return
                return announce(*args, **kwargs)
            destination.announce = drop_once
    print(json.dumps(dict(ready=ready)), flush=True)
    for line in sys.stdin:
        req = json.loads(line)
        cmd, data = req["cmd"], req.get("args")
        result = None
        if cmd == "quit":
            break
        if inbox and cmd == "announce":
            quota.dest.announce()
        elif inbox and cmd == "writer":
            quota.allowed = bytes.fromhex(data) if data else None
        elif inbox and cmd == "fault":
            quota.fail_write = data
        elif upload and cmd == "put":
            result = sender.send(bytes.fromhex(data))
        elif not storage:
            raise ValueError("No storage")
        elif cmd == "announce":
            router.propagation_destination.announce(app_data=router.get_propagation_node_app_data())
        elif cmd == "allow":
            address = bytes.fromhex(data)
            until(lambda: RNS.Identity.recall(address))
            router.allow(RNS.Identity.recall(address).hash)
        elif cmd == "traffic" and upstream:
            iface, = [i for i in RNS.Transport.interfaces if i.name == "upstream"]
            result = [iface.rxb, iface.txb]
        elif cmd == "replicate":
            replicate(router, bytes.fromhex(data))
        elif cmd == "age":
            assert router.MESSAGE_EXPIRY == 30 * 86400
            age(router, bytes.fromhex(data[0]), data[1])
        elif cmd == "limit":
            router.set_message_storage_limit(kilobytes=data / 1000)
            assert router.message_storage_limit == data
        elif cmd == "clean":
            router.clean_message_store()
        elif cmd == "files":
            result = {k.hex(): v[1] for k, v in router.propagation_entries.copy().items()}
        else:
            raise ValueError(cmd)
        print(json.dumps(dict(id=req["id"], ok=result)), flush=True)


if __name__ == "__main__":
    serve(Path(sys.argv[1]), **json.loads(sys.argv[2]))
