---
keywords: [no connection, no internet, guest Wi-Fi, server unavailable, not loading, node unavailable, offline, chat does not connect]
---

# No connection to the network

The feed does not load, the server is unavailable, the chat does not connect: what to check.

## The feed does not load

If no node answered, instead of the feed you see **“Server temporarily unavailable”** and a **“Refresh”** button. The app looks for a live proxy and switches to it by itself, and if none answers, the desktop and Android apps connect to nodes directly. So usually it is enough to wait and press **“Refresh”**. See [Network and nodes](network.md).

If you have opened this feed before, instead of the error you see the copy saved on the device, with the note “The Bastyon network is not responding — showing the feed saved…” and a **“Retry”** button — see [Without a network](#without-a-network).

If nothing loads on any screen:

- check your internet — open any website;
- if [Tor](tor.md) is on, it may be the cause, see below;
- if your provider blocks the Bastyon proxies (as is now the case in Russia), make sure **“Settings”** → **“System”** → **“Network connection”** (or the menu of the Tor icon in the header) is set to **“Auto”** or **“Direct to nodes”**, see [Proxy or direct to nodes](network.md#proxy-or-direct-to-nodes). This does not work in the browser: there you need a VPN;
- if you are on a VPN or a corporate network, it may block the nodes: the proxies use port 8899 and live updates use 8099; directly, nodes answer on ports 38881 and 8887.

## Without a network <!-- #offline -->

When the device is not connected to anything, a **“No network”** bar shows above the feed and in the Video and Audio sections, with a **“Downloads”** link for signed-in users. While there is no network, the app does not try to reach it and does not drain the battery.

A feed you have opened before is there even without a network: the app keeps the first page of the last six feeds on the device — one for each tab, language and set of filters. A note above it says when it was saved. The next pages load when the network is back. A feed you have not opened yet and a profile that has not loaded show “No network connection. It will load once the connection is back.”.

When the network comes back, the feed, profile, chats and notifications load by themselves — there is nothing to press.

Without a network you still have:

- help — it is built into the app;
- [downloaded videos and audio](offline-video.md);
- the chat list and messages loaded before, and [mesh messaging](mesh.md);
- the first page of feeds you have opened, and posts that were already on screen before the network dropped.

## Connected, but nothing loads <!-- #no-internet -->

Sometimes the device is connected but there is no internet: café, hotel or train Wi-Fi before you sign in on its page, a router that lost its provider, a block. Then instead of the feed and profiles you see “Connected, but Bastyon is not answering…”, or the saved feed if you have opened it before.

The app notices this within seconds instead of waiting half a minute for each server. While there is no connection, it checks by itself: after a few seconds, then every half minute, and right away when the network changes or you return to the app. As soon as Bastyon answers, the feed, profiles, notifications and chats load by themselves. In the desktop and Android apps in **“Auto”** mode it also switches to nodes directly if they answer.

What to do:

- on guest Wi-Fi, open any website in the browser — the network sign-in page appears; sign in and return to the app;
- if websites open but Bastyon does not, the proxies may be blocked — see [The feed does not load](#the-feed-does-not-load).

## Tor does not connect

While Tor is connecting, the app does not go online — nothing loads. If the connection is stuck at the same percentage, your provider is most likely blocking Tor. Open the Tor menu in the header, choose **“Automatic”** or other bridges — see [Tor](tor.md#bridges) — and press **“Apply”**. If that does not help, turn Tor off: the app reloads and works directly.

## The chat does not connect

In the messenger header, next to **“Messages”**, a spinner turns and a note says what is going on:

- **“Connecting…”** and **“Updating…”** — all is well, wait. “Updating…” means the list is already on screen, but it is from last time, and fresh messages and counters are still coming from the server. If the server does not answer for more than a minute, the app repeats the request by itself. If that does not help, send the [app details](report-bug.md) to support while the label is still showing: they show which step it is stuck on;
- **“No connection, reconnecting…”** — the connection dropped; the app reconnects by itself as soon as it is back. If your internet works and the spinner keeps turning, restart the app.
- **“Sync error”** on a red bar — the reason follows the colon: “no connection to the chat server”, “the chat server did not answer in time”, “the chat server returned error” with its code, “Tor is not ready yet”. If the server dropped the sign-in (for example, you signed out on all devices), the app signs in again by itself. Below, in small print, is a technical note: send it to support if the error does not go away. **“Retry”** tries right away instead of waiting for the next attempt.

If chat sign-in fails and you use [Tor](tor.md), wait for "Connected to the Tor network". The app retries automatically. If the error persists, press "Retry" when the button becomes available.

For help, press "Copy for support". The `login tor wait=...` line shows how long the app waited for Tor to start. For `login timeout`, `request` shows the request time in milliseconds and `route=tor` or `route=direct` identifies the selected route. Send only the diagnostic line to support. Keep your keys, recovery words and messages private.

The chat list and the messages loaded before are visible even without a connection: they are kept on the device.

## The explorer

If a proxy is pinned in the [blockchain explorer](explorer.md) and it does not answer, you see **“Node unavailable”**. Press **“Reset node and retry”** — the explorer goes back to the same proxy as the rest of the app.

## What to check in the explorer

**“Blockchain explorer”** → the **“Network”** tab → **“Connection and proxies”**:

- **“Device”** — **“No internet”** means the device has no connection at all;
- **“Proxy”** and **“Node”** — which proxy and node the last answer came through, and how long it took; a dash means no answers yet;
- below — which Bastyon proxies respond: the **“Build the network map”** button checks them.

The height of the last block and when it came out are in the explorer header. If the block is old, the node has fallen behind the network, and fresh posts and transfers will show up late. These details come in handy if you write to the developers — see [Reporting a bug](report-bug.md).

## See also

- [Network and nodes](network.md)
- [Tor](tor.md)
- [Reporting a bug](report-bug.md)
