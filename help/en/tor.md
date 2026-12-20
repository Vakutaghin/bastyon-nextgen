---
keywords: [Tor, anonymity, bridges, automatic bridges, obfs4, WebTunnel, Snowflake, meek, IP address, censorship]
---

# Tor

How to hide your IP address from nodes and chat servers: turn on Tor in the app, choose bridges, and understand what bypasses Tor.

## Turning it on

Tor is in the desktop app and on Android; the browser and iPhone do not have it. Click the Tor icon in the header and flip the switch. The block above it, **“Network connection”**, is about working without Tor: [proxy or direct to nodes](network.md#proxy-or-direct-to-nodes); while Tor is on, that choice has no effect. The first time, the app explains what goes through Tor — press **“Enable”**.

On a computer, Tor is downloaded the first time — about 20 MB. The app takes it from its own mirror on GitHub or, if it is not there, from the Tor Project site, and checks it against the checksum built into the app. When a new app version ships a newer Tor, the previous one keeps working: the new one downloads through it in the background and takes over the next time you turn Tor on. On Android, Tor is already built into the app. Then Tor connects to its network — the menu shows how far along it is and through which bridges, and once done, **“Connected to the Tor network”**.

While Tor is connecting, the app waits and does not go online directly. If Tor cannot connect, requests are not sent at all: the app will not quietly bypass Tor. Tor, once on, also starts the next time you launch the app.

## Bridges

If your provider blocks Tor — as in Russia — bridges help to connect. In the Tor menu, under **“Bridges”**:

- **“Automatic”** — selected from the start. The Tor Project works out your country from your IP address and suggests bridges; the app tries them one by one — first the ones suggested for your country, then the built-in ones — and remembers the one that worked. In a country without blocking, Tor connects without bridges;
- **“No bridges”** — a normal connection;
- Snowflake — disguises Tor as a video call;
- **“obfs4 (built-in)”** — well-known bridges that come with Tor. Where Tor is blocked seriously, these are blocked first;
- **“meek (via CDN, slow)”** — disguises Tor as traffic to a large content delivery network. Slow, but gets through almost everywhere;
- **“Custom bridges”** — paste bridges one per line: obfs4, WebTunnel, Snowflake, or meek. The **“Get bridges”** button asks the Tor Project for fresh bridges for your country. If Tor is already connected, the request goes through it, so the button works even where the Tor Project is blocked, as in Russia. Without a connected Tor it usually cannot get through from Russia — see “How automatic bridges work” below. The @GetBridgesBot Telegram bot and bridges.torproject.org also hand out bridges, but the site is blocked in Russia. Lines that do not look like a bridge are skipped, and the app tells you how many.

Press **“Apply”** — Tor restarts with the new bridges. While it restarts, requests wait for it and do not go out directly.

If the connection makes no progress for a long time, the menu warns that the method seems blocked — choose another one. If none of the methods worked in **“Automatic”** mode, press **“Retry”** or add your own bridges.

<details>
<summary>How automatic bridges work</summary>

The app asks Moat, the Tor Project service that hands out bridges. The Tor Project site is blocked in Russia, so the request goes through meek: the provider sees traffic to a content delivery network, while the encryption runs end to end to the Tor Project. Moat works out the country from the IP address the request came from — just as when Tor Browser requests bridges — and the menu shows it.

Sometimes Moat itself is out of reach: in Russia the content delivery network that meek goes through is blocked. Then the app waits for it no longer than half a minute and tries the built-in methods: first Snowflake through Google's AMP cache, then plain Snowflake, meek and obfs4. The Tor Project recommends Snowflake through the AMP cache for Russia, but Tor's built-in bridges do not include it — the app adds it. Plain Snowflake finds its proxy through the same blocked content delivery network, and where that network is blocked the built-in obfs4 bridges usually are too. From a home connection in Russia the first connection takes one and a half to three minutes this way.

Once connected over Snowflake or meek, the app asks the Tor Project, through Tor itself, for faster bridges — obfs4 and WebTunnel — and tries them first the next time. From a home connection in Russia the next connection then took 15 seconds instead of 47. Through Tor the Tor Project sees the exit relay’s address rather than yours, so the app names the country itself: the one the Tor Project detected earlier, or the one that matches the device’s time zone. If these bridges do not connect, the app goes back to the method that worked before and does not ask for new ones for a day.

An attempt that makes no progress for a minute and a half gives way to the next one; meek, the slowest, gets four minutes. The app remembers the method that worked and tries it first next time, without asking Moat.

</details>

## What goes through Tor

- requests to nodes — everything you read and publish, and the wallet;
- the chat;
- downloading the [voice input](voice-input.md) model.

## What bypasses Tor

On Android, images, video, music and mini apps go through Tor. External links open in your regular browser, which uses its own connection settings.

On desktop and Android, Tor cannot hide [mesh radio signals](mesh.md). A listener can locate the transmitter even if the message contains no coordinates. Reticulum disables hubs and local network discovery. RNode over USB remains available on supported devices. Meshtastic and MeshCore connect directly to the radio.

On a computer, the app’s windows themselves cannot be routed entirely through Tor on every system, so whatever they would load directly goes another way while Tor is on:

- **images** — photos in posts, avatars, video and link previews — are loaded by the app itself through Tor and shown as usual. While Tor is connecting they are missing; once it connects they appear. Through Tor images load more slowly than directly;
- **videos** can be watched only directly: the app warns **“Video will bypass Tor”** — the PeerTube server will see your IP address — and plays the video after **“Watch bypassing Tor”**. Node requests and the chat stay in Tor. To watch a video without leaving Tor, download it: the download goes through Tor, and a downloaded video plays from the disk — see [Download to watch offline](offline-video.md);
- **music and podcasts** in the mini player also play only directly: instead of the track title you see “Audio will bypass Tor: the PeerTube server will see your IP address” and a **“Listen bypassing Tor”** button. Your consent lasts while the app is open;
- **YouTube and other embeds** and **mini apps** are turned off;
- **IPFS** does not work at all — see [Files and IPFS](ipfs.md);
- **links** from posts and chats open in your regular browser, and it goes online on its own, without the app's Tor.

## Turning it off

Flip the switch in the Tor menu off. The app reloads and goes online directly from then on.

## See also

- [Privacy: what others can see](privacy.md)
- [Images or videos do not show](media-problems.md)
- [Network and nodes](network.md)
