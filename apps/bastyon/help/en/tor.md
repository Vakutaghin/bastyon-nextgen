---
keywords: [Tor, anonymity, bridges, automatic bridges, obfs4, WebTunnel, Snowflake, meek, IP address, censorship]
---

# Tor

How to hide your IP address from nodes and chat servers: turn on Tor in the app, choose bridges, and understand what bypasses Tor.

## Turning it on

Tor is in the desktop app and on Android; the browser and iPhone do not have it. Click the Tor icon in the header and flip the switch. The block above it, **“Network connection”**, is about working without Tor: [proxy or direct to nodes](network.md#proxy-or-direct-to-nodes); while Tor is on, the switch is locked. Auto can use nodes via Tor for public reading and notifications. The first time, the app explains what goes through Tor — press **“Enable”**.

On a computer, the initial Tor package downloads directly. The app takes it from its own mirror on GitHub or, if it is not there, from the Tor Project site, and checks it against the checksum built into the app. When a new app version ships a newer Tor, the previous one keeps working: the new one downloads through it in the background and takes over the next time you turn Tor on. On Android, Tor is already built into the app. Then Tor connects to its network — the menu shows how far along it is and through which bridges, and once done, **“Connected to the Tor network”**.

If the initial download is unavailable, transfer the original Tor Expert Bundle (.tar.gz) to the computer. In Tor module settings, choose "Install Tor from file". The file dialog shows the exact archive name for your system. The app checks SHA-256 against its built-in value before unpacking. A different version or platform will be rejected.

Bastyon first checks the saved route. Node and chat requests wait for Tor. If it fails, these requests do not switch to a direct connection. Package installation and bridge requests are described separately below. Bastyon remembers your choice on restart.

**If Tor connects but chat does not open.** A working Tor route does not guarantee that nodes or Matrix are reachable. Retry chat login. If it fails again, report the chat error code such as `login timeout`, app version and platform. For a Tor menu error, report the code in parentheses, such as `tor_window`. Keep bridge addresses, keys and message contents private.

If Bastyon cannot read the Tor setting, load the bundled module or confirm the window's network route, the Tor menu shows the reason. Settings and downloaded files remain available. Check free storage and, on Android, updates for Bastyon and Android System WebView. For a setting or route error, "Retry" reloads the window. Save your changes first.

Android stores your choice in both the app and the WebView. If either has Tor enabled, Bastyon keeps it enabled. External videos and mini-apps wait for the WebView proxy to be confirmed. To allow connections without Tor, explicitly switch it off. Servers can then see your IP address.

## Bridges

If your provider blocks Tor — as in Russia — bridges help to connect. In the Tor menu, under **“Bridges”**:

- **“Automatic”** — selected from the start. The Tor Project works out your country from your IP address and suggests bridges; the app tries them one by one — first the ones suggested for your country, then the built-in ones — and remembers the one that worked. In a country without blocking, Tor connects without bridges;
- **“No bridges”** — a normal connection;
- Snowflake — disguises Tor as a video call;
- **“obfs4 (built-in)”** — well-known bridges that come with Tor. Where Tor is blocked seriously, these are blocked first;
- **“meek (via CDN, slow)”** — disguises Tor as traffic to a large content delivery network. Slow, but gets through almost everywhere;
- **"Custom bridges"** - paste one bridge per line or select **"Get bridges"**. The initial Tor package downloads directly. While connected, bridge requests use Tor only. Before connection, manual requests and automatic selection may use a separate meek channel via a CDN. This can take several minutes. Android already includes the package. A failed request leaves the list unchanged.

Press **“Apply”** — Tor restarts with the new bridges. While it restarts, requests wait for it and do not go out directly.

If the connection makes no progress for a long time, the menu warns that the method seems blocked — choose another one. If none of the methods worked in **“Automatic”** mode, press **“Retry”** or add your own bridges.

If Tor stops or the local connection to it fails, Bastyon will try to restore it up to twice in five minutes. If the connection stalls, press "Retry". Requests normally wait up to two minutes for Tor. As bootstrap progresses, the default wait can extend to five minutes from the start of the request. You can read a saved feed during startup when available. Once connected, the app retries affected active reads and resumes a pending login, respecting any delay requested by the chat server.

If no bridge is accepted, your previous setup stays in effect. If only some bridges are accepted, the app shows how many it accepted and how many lines it skipped. Your original text stays in the field for editing. The accepted bridges load on the next launch.

<details>
<summary>How automatic bridges work</summary>

The Tor Project service Moat provides bridges. Before Tor connects, automatic selection may use a separate meek connection through a CDN. Moat infers the country from the requesting IP address. The country shown helps select bridges and does not verify the route of your requests.

Starting meek can take up to 15 seconds, each exchange up to 30 seconds, and a request via Tor up to 90 seconds. Several requests may run in sequence. If Moat is unavailable, automatic selection tries built-in methods.

After connecting over Snowflake or meek, the app may request spare bridges over Tor. It uses a time zone hint for the country when available. Saved bridges are tried on the next connection.

An attempt that makes no progress for a minute and a half gives way to the next one; meek, the slowest, gets four minutes. The app remembers the method that worked and tries it first next time, without asking Moat.

</details>

## What goes through Tor

- requests to nodes — everything you read and publish, and the wallet;
- the chat;
- downloading the [voice input](voice-input.md) model.

## What bypasses Tor

Save forms first. A route change closes the mini-app session and clears temporary permissions. Losing the connection may discard unsaved edits. Visible images are retried after reconnection. A placeholder may remain if the source is unavailable.

On Android, remote images, video and mini-apps in the Bastyon window wait for confirmation of the Tor proxy. External browsers use their own connection settings. Standalone Barteron does not inherit Tor from Bastyon.

On desktop and Android, calls, video sharing between viewers (P2P), IPFS and IPNS are blocked. Enabling Tor ends an active call. Bastyon withholds location from mini-apps even with a previous grant. Choose a location manually where available.

On desktop and Android, Tor cannot hide [mesh radio signals](mesh.md). A listener can locate the transmitter even if the message contains no coordinates. Reticulum disables hubs and local network discovery. RNode over USB remains available on supported devices. Meshtastic and MeshCore connect directly to the radio.

On a computer, the app’s windows themselves cannot be routed entirely through Tor on every system, so whatever they would load directly goes another way while Tor is on:

- **images** — photos in posts, avatars, video and link previews — are loaded by the app itself through Tor and shown as usual. While Tor is connecting they are missing; once it connects they appear. Through Tor images load more slowly than directly;
- **videos** can be watched only directly: the app warns **“Video will bypass Tor”** — the PeerTube server will see your IP address — and plays the video after **“Watch bypassing Tor”**. Node requests and the chat stay in Tor. To watch a video without leaving Tor, download it: the download goes through Tor, and a downloaded video plays from the disk — see [Download to watch offline](offline-video.md);
- **music and podcasts** in the mini player also play only directly: instead of the track title you see “Audio will bypass Tor: the PeerTube server will see your IP address” and a **“Listen bypassing Tor”** button. Your consent lasts until the next route change or until you close the app.
- **YouTube and other embeds** and **mini apps** are turned off;
- **IPFS** does not work at all — see [Files and IPFS](ipfs.md);
- **links** from posts and chats open in your regular browser, and it goes online on its own, without the app's Tor.

## When the connection changes

Turning on Tor or switching bridges interrupts network requests and reconnects notifications. If you just sent a payment, post or message, check whether it arrived before trying again.

Streaming may stop. On desktop, you will need to approve direct playback again. On Android, wait for Tor to connect and press play if needed. Downloaded files stay on your device. If a download stays paused, resume it from Downloads.

## Turning it off

Turn off the switch in the Tor menu. On desktop, the window may reload. Once the app confirms that Tor is off, it uses your regular connection. If there is an error, check the status in the Tor menu.

## See also

- [Privacy: what others can see](privacy.md)
- [Images or videos do not show](media-problems.md)
- [Network and nodes](network.md)
