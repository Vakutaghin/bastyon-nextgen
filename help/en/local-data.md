---
keywords:
  - cache
  - clear cache
  - web cache
  - cache limit
  - local data
  - storage
  - disk space
  - decrypted messages
  - private window
  - uninstall
  - unsent messages
  - names and avatars
---

# What is stored on your device

Which data the app keeps on your computer or phone, how much space the cache takes, how to clear it and what happens in a private browser window.

Everything published is stored on the network. On the device the app keeps only what is needed for convenience and speed, and it sends none of it anywhere.

## What is on the device

- **Account keys** — encrypted, see [Protection on this device](device-protection.md). And the list of saved accounts.
- **App settings**: language, theme, feed, notifications.
- **Drafts** of posts and comments.
- **A copy of private lists and favorites** — so they open at once and without a network. The lists themselves are kept in your account data on the chat server, see [Private lists](media-library.md).
- **Search history.**
- **Decrypted messages** — so that conversations are not decrypted again every time you open them. This can be turned off, see below.
- **Saved chats** — if you turned saving on: encrypted with the account key, see [Chats saved on this device](chat-archive.md).
- **Unsent messages** — those that did not go out to the chat, until you send them again or delete them: text and attachments up to 25 MB. They are encrypted with a key derived from the account key, so they cannot be read without the account key. After you sign out they stay on the device and come back to the chat the next time you sign in. See [If a message was not sent](messages.md#if-a-message-was-not-sent).
- **Notifications** that have already arrived.
- **The first page of feeds** you have opened — the last six, so the feed shows even without a network, see [Without a network](connection-problems.md#without-a-network). An account’s feeds are erased when you sign out of it or remove it from the device.
- **Names of people** you have seen in the feed, comments and chats — up to 3000 people, and small previews of their avatars — up to 800, about 5 KB each. Captions show nicknames and avatars right after launch, even without a network, and avatars are not downloaded again. They are erased when you sign out or remove any account from the device.
- **The places where you stopped watching** videos.
- **Downloaded videos and tracks** — if you downloaded any, see [Download to watch offline](offline-video.md). These are ordinary video files, they are not encrypted. Only the videos downloaded automatically from subscriptions go away on their own — after a week, unless you tap **“Keep”**. Everything else you can delete on the Downloads tab or in the settings, under **“Downloaded videos”**.
- **Web cache** — pictures, videos and pages the app has already downloaded.
- The [voice input](voice-input.md) models, and in the desktop app also the [Tor](tor.md) and [IPFS](ipfs-module.md) programs, the [video compression module](video-compression.md), the [mesh networks module](mesh.md) and your [files in IPFS](my-files.md). Which of them are downloaded and how much space they take is shown on the **“Modules”** tab in the settings; you can download or remove them there too.

In Orbit, open download settings and select System to check how much space your downloads use. Removing all downloads from System affects every account on this device. To remove only your own downloads, use the Downloads tab in Video or Audio.

## The cache and its limit

In the desktop app: **“Settings”** → the **“System”** tab → the **“Local data”** section.

- **“Web cache”** — pictures, videos and pages. You see how much space it takes and can choose a limit: 100 MB, 250 MB, 512 MB (the default) or 1 GB. When the cache is above the limit, the app clears it by itself — at startup and every half an hour. The **“Clear”** button does it right away. Accounts, keys and settings are not touched.
- **“IPFS cache”** — what you opened through the [IPFS module](ipfs-module.md); the row is there while the module is downloaded. The limit is from 512 MB to 5 GB, 2 GB by default. **“My files”** stay when it is cleared.

## Decrypted messages

The **“Keep decrypted messages”** switch is in the same section. When it is on, chats open faster, but message texts are stored on the device unencrypted. Turning it off erases the saved texts, and messages are decrypted again at every start. When you sign out of an account they are erased anyway.

## Clearing saved data

**“Settings”** → the **“System”** tab → **“Clear saved data”**. This removes viewing positions, decrypted messages, saved notifications, saved feeds and people’s names and avatars — the app loads all of that again later. Accounts, keys, settings and favorites stay.

## Private windows and blocked storage

If the browser does not let websites store data — for example, in a private window or with strict settings — the app shows **“Local storage is unavailable”**. It keeps working, but loads everything again, and after the window closes it forgets everything, including your sign-in. Usually a reload or a regular browser window helps.

## Removing everything

1. If you saved chats on the device, delete them: **“Settings”** → **“Chats”** → **“Delete all saved chats”**. After signing out they stay on the device encrypted, so they open again when you sign back in.
2. Sign out of all accounts — see [Several accounts and signing out](accounts.md). This removes the keys from the device.
3. Uninstall the app.
4. In the desktop app, also delete the data folder — Tor, IPFS, the voice input models and the web cache stay there:
   - macOS: `~/Library/Application Support/com.bastyon.app` and `~/Library/Caches/com.bastyon.app`
   - Windows: `%APPDATA%\com.bastyon.app` and `%LOCALAPPDATA%\com.bastyon.app`
   - Linux: `~/.local/share/com.bastyon.app`

On Android everything is removed together with the app.

## See also

- [Privacy: what others can see](privacy.md)
- [Several accounts and signing out](accounts.md)
- [Settings](settings.md)
