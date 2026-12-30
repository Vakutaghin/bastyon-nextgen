---
keywords: [IPFS module, Kubo, IPFS node, install IPFS, update IPFS, remove IPFS, disk space]
---

# The IPFS module

What gets installed on your computer for IPFS, how much space it takes, how it updates, and how to stop or remove it.

## What it is

The IPFS module is Kubo, the main program of the IPFS network. It serves your files, also reaches files on home computers that a browser cannot get to, and shows websites right in the viewer window. It exists only in the desktop app. IPFS links can be opened without it too — see [Opening an IPFS link](open-ipfs-links.md).

The local IPFS module (Kubo 0.43.0) requires macOS 12 or later on both Intel and Apple Silicon. On earlier versions of macOS, open IPFS links through a gateway.

The module does not install itself. The app downloads it — about 80 MB — when you share your first file, choose **“Install IPFS module (~80 MB)”** when opening an IPFS link, or press **“Install & start (~80 MB)”** in the IPFS menu. The app takes the program from its own mirror on GitHub or, if it is not there, from the IPFS release on GitHub or the IPFS site, and checks it against the checksum built into the app: it will not install a tampered copy.

The module runs while Bastyon is open and stops together with the app. Unless you pressed **“Stop”**, it starts on its own the next time the app starts, including after an update. It does not start while [Tor](tor.md) is on.

The module updates together with the app. When a new Bastyon version brings a new version of Kubo, it downloads in the background — through Tor if Tor is on — and takes over the next time the module starts; until then the old one works. The installed version is shown in **“Settings”** → **“Modules”**.

## The IPFS icon in the header

The icon shows the module’s state: a grey globe means off, a green one means running, a spinner means installing or starting, a triangle means an error. The icon’s menu has:

- a status line, for example **“Local IPFS node running”** or **“IPFS module installed (stopped)”**;
- **“Install & start (~80 MB)”**, **“Start”** or **“Stop”**. While the module installs, there is also **“Cancel installation”**;
- **“My files”** — see [My files](my-files.md);
- **“Open IPFS browser”** — an address bar for an IPFS link, see [Opening an IPFS link](open-ipfs-links.md).

## What it serves

Only your files: those you shared and those you chose to **“Keep sharing”** from a chat. Files you only opened stay in the module’s cache but are not served to others.

## Disk space

Everything you open through the module ends up in its cache. The cache does not grow beyond its limit — 2 GB by default: when it is 90% full, the module deletes old data by itself, and the app checks it every half an hour. The limit and the **“Clear”** button are in **“Settings”** → **“System”** → **“IPFS cache”**, see [What is stored on your device](local-data.md). **“My files”** stay when it is cleared.

The module keeps a copy of the files you share for as long as you share them, and they take as much space as they weigh. To free the space, press **“Stop sharing”** in [My files](my-files.md).

## Removing it

**“Settings”** → **“Modules”** tab → **“IPFS module”** → **“Remove module”**. You can also download the module there — **“Download and turn on”** — and see how much disk space it takes.

The program and the whole cache are deleted from disk, your files are no longer served, and the lists in My files and the connected [storage service](ipfs-remote-pin.md) have to be set up again. IPFS links can still be opened without the module, by the IPFS node in the app window.

## See also

- [My files](my-files.md)
- [Opening an IPFS link](open-ipfs-links.md)
- [Tor](tor.md)
