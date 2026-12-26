"""Headless compatibility with upstream NomadNet 1.5.2, RNS 1.6.2 and rrcd 0.3.2."""

import base64
import json
import socket
import sys
import time
from pathlib import Path
from tempfile import TemporaryDirectory
from types import SimpleNamespace

from delivery import Process
from nomad import client, wait_for


def network(root, port):
    import RNS

    (root / "config").write_text(f"""[reticulum]
  share_instance = No
[stamps]
  destination_value = 5
  destination_cost = 4
[logging]
  loglevel = 1
[interfaces]
  [[loopback]]
    type = TCPClientInterface
    enabled = yes
    target_host = 127.0.0.1
    target_port = {port}
""")
    return RNS.Reticulum(configdir=str(root))


def channel(root, port, hub):
    import RNS
    from nomadnet.RRC import RRCManager

    app = SimpleNamespace(
        identity=RNS.Identity(),
        storagepath=str(root),
        peer_settings={"display_name": "Nomad"},
        rns=network(root, port),
    )
    h = RRCManager(app).add_hub(bytes.fromhex(hub))
    print('{"ready":true}', flush=True)
    h.connect()
    wait_for(lambda: h.status == h.STATUS_CONNECTED, 30)
    h.join_room("lab")
    wait_for(lambda: "lab" in h.rooms)
    print('{"joined":true}', flush=True)
    wait_for(lambda: any(msg.text == "hello Nomad" for msg in h.get_messages("lab")))
    h.send_message("lab", "hello Bastyon")
    sys.stdin.readline()


def reference(root, port):
    import RNS
    from nomadnet.Node import Node
    from PIL import Image

    (root / "config").write_text(f"""[reticulum]
  share_instance = No
[stamps]
  destination_value = 5
  destination_cost = 4
[logging]
  loglevel = 1
[interfaces]
  [[loopback]]
    type = TCPServerInterface
    enabled = yes
    listen_ip = 127.0.0.1
    listen_port = {port}
""")
    rns = RNS.Reticulum(configdir=str(root))
    pages = root / "pages"
    files = root / "files"
    pages.mkdir()
    files.mkdir()
    (pages / "index.mu").write_text(">Home")
    (pages / "members.mu").write_text(">Members")
    (files / "note.txt").write_text("private")
    print('{"ready":true}', flush=True)
    owner = sys.stdin.readline().strip()
    for acl in [pages / "members.mu.allowed", files / "note.txt.allowed"]:
        acl.write_text(owner)
    Image.new("RGB", (8, 8), "blue").save(pages / "pixel.webp")
    echo = pages / "form.mu"
    echo.write_text('#!/bin/sh\nprintf "%s" "$field_post"\n')
    echo.chmod(0o700)
    app = SimpleNamespace(
        rns=rns,
        identity=RNS.Identity(),
        pagespath=str(pages),
        filespath=str(files),
        peer_settings={
            "served_page_requests": 0,
            "served_media_requests": 0,
            "served_file_requests": 0,
            "node_connects": 0,
        },
        node_name="Reference",
        node_link_cost=17.8,
        node_stamp_value=None,
        node_announce_interval=3600,
        page_refresh_interval=3600,
        file_refresh_interval=3600,
        node_announce_at_start=False,
        disable_propagation=True,
    )
    node = Node(app)
    time.sleep(0.5)
    node.announce()
    print(json.dumps({"node": node.destination.hexhash}), flush=True)
    sys.stdin.readline()


def check(root, port, binary):
    import RNS

    owner = RNS.Identity.from_bytes(bytes(range(1, 65))).hexhash
    with (
        Process(sys.executable, __file__, "node", root, str(port)) as peer,
        Process(binary) as m,
    ):
        peer.wait(lambda a: a.get("ready"))
        alice = client(m, root, port, 1)
        peer.proc.stdin.write(owner + "\n")
        peer.proc.stdin.flush()
        addr = peer.wait(lambda a: "node" in a)["node"]
        m.wait(lambda a: a.get("ev", {}).get("dest") == addr)

        def page(name, **kwargs):
            return alice("page", node=addr, path="/page/" + name + ".mu", **kwargs)[
                "content"
            ]

        assert page("index") == ">Home"
        assert page("form", data={"field_post": "received"}) == "received"
        assert "Not Allowed" in page("members")
        assert page("members", identify=True) == ">Members"
        assert "Not Allowed" in page("members")
        assert (
            alice("download", node=addr, path="/file/note.txt", token="0")["kind"]
            == "page"
        )
        result = alice(
            "download", node=addr, path="/file/note.txt", identify=True, token="1"
        )
        assert Path(result["path"]).read_bytes() == b"private"
        img = alice("media", node=addr, path="/media/pixel.webp")
        assert (
            base64.b64decode(img["image"]) == (root / "pages/pixel.webp").read_bytes()
        )
        print("upstream Node, form, ACL, media verified", flush=True)


def conversation(root, port, binary):
    with (
        Process(
            sys.executable,
            Path(__file__).with_name("nomad.py"),
            "server",
            root,
            str(port),
        ) as peer,
        Process(binary) as m,
    ):
        hub = peer.wait(lambda a: "hub" in a)["hub"]
        alice = client(m, root, port, 1)
        path = root / "nomad"
        path.mkdir()
        with Process(sys.executable, __file__, "room", path, str(port), hub) as other:
            other.wait(lambda a: a.get("ready"))
            for _ in range(3):
                time.sleep(0.8)
                peer.send(announce=True)
            other.wait(lambda a: a.get("joined"))
            alice("connect", hub=hub, nick="Alice")
            alice("send", hub=hub, kind=10, room="lab")

            def event(kind, body=None):
                return any(
                    e["kind"] == kind and (body is None or body == e["body"])
                    for e in alice("poll", hub=hub)["events"]
                )

            wait_for(lambda: event(11))
            alice("send", hub=hub, kind=20, room="lab", text="hello Nomad")
            wait_for(lambda: event(20, "hello Bastyon"))
            print("upstream RRC, both directions verified", flush=True)


if __name__ == "__main__":
    if sys.argv[1] == "node":
        reference(Path(sys.argv[2]), int(sys.argv[3]))
    elif sys.argv[1] == "room":
        channel(Path(sys.argv[2]), int(sys.argv[3]), sys.argv[4])
    else:
        for test in [check, conversation]:
            with TemporaryDirectory() as directory:
                with socket.socket() as sock:
                    sock.bind(("127.0.0.1", 0))
                    port = sock.getsockname()[1]
                test(Path(directory), port, sys.argv[1])
