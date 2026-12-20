---
keywords:
  - player
  - video quality
  - speed
  - fullscreen
  - autoplay
  - background playback
  - subtitles
  - chapters
---

# Watching videos

Quality, speed, fullscreen, keyboard shortcuts and what to do if a video does not play.

## The player

The player works like YouTube’s.

**On a computer.** Click a clip to start it, click again to pause. A double click makes the video fullscreen. The bar at the bottom shows up when you move the mouse over the clip and hides after three seconds while it plays; when paused, it stays. On the bar:

- play and pause and sound — the volume slider slides out when you hover over the sound icon;
- the time and the name of the current chapter;
- the gear: **“Quality”** and **“Speed”**. Quality is **“Auto”** by default — the player picks it for your connection speed, and the menu shows which one it chose. The chosen quality is remembered: every clip starts with it until you change it. If a clip does not have it, the nearest lower one is used. Speed goes from 0.25 to 2, and **“Normal”** is 1. The chosen speed is remembered: every clip and track in the app plays at it until you change it;
- picture-in-picture, if the system supports it, and fullscreen.

Above the bar is the progress bar. Hover over it: the time of that spot appears above the cursor, and a click takes you there.

**On a phone.** A tap shows or hides the buttons, and the clip keeps playing. Play and pause is the big button in the middle, settings are the gear at the top right, fullscreen is at the bottom right. A double tap on the left or right third of the clip jumps 10 seconds back or forward; keep tapping without a pause and every tap adds another 10 seconds. While you hold a finger on the clip, it plays twice as fast. In fullscreen a landscape clip turns sideways, and swiping down brings it back.

Only one clip plays at a time: start another and the first one pauses. In the feed, a clip you scroll off the screen pauses too. In an open post, the post window and a playlist it doesn't: you can read comments or scroll “Up next” while the clip plays.

**Where you stopped.** If you close a clip longer than a minute and a half halfway through, next time it continues from the same place. The position is kept on this device.

**Chapters.** If the video’s description has timecodes — `0:00 Intro`, `3:15 The main part` — they become chapters: the progress bar splits into parts, and the current chapter’s name shows next to the time and above the cursor. Click a timecode in the text to jump to that moment.

**Subtitles.** If the clip has subtitles on PeerTube, they turn on by themselves.

## Keyboard shortcuts

The keys act on the fullscreen clip, or if there is none, on the one that is playing or was started last. Until you have started any clip, the space bar scrolls the page as usual. While the messenger is open — full screen, or as a window you are working in — the keys are its own, not the video’s behind it.

| Key | What it does |
|---|---|
| Space or K | play and pause |
| ← and → | back and forward 5 seconds |
| J and L | back and forward 10 seconds |
| 0–9 | to the start, 10%, 20% … 90% of the clip |
| Home and End | to the start and the end |
| comma and period | one frame back and forward, while paused |
| ↑ and ↓ | volume by 5% |
| M | sound on/off |
| F | fullscreen |
| I | picture-in-picture |
| Shift + > and Shift + < | faster and slower |
| Esc | close the menu, leave fullscreen |
| Shift + ? | list of keys — **“Keyboard shortcuts”** |

Other shortcuts of the app are in [Keyboard shortcuts](keyboard-shortcuts.md).

## Autoplay and embedded videos

In the [settings](settings.md):

- **“Autoplay videos”** — a clip starts playing as soon as it appears on the screen. Off by default;
- **“Show embedded videos”** — YouTube and Vimeo players right in the post, see [Video and audio](video.md).

## More from this author

On a video post’s page, under the clip, there is **“More from this author”**: their other clips. Click one to go to it.

## On a phone

In the Android app a clip or audio keeps playing when you minimise the app or turn off the screen. You can control it from the notification and the lock screen: pause, play, seeking. While the app is minimised, only the clip's sound plays, taken from the lightest quality: the picture is not visible anyway. When you minimise the app, the sound may pause for a second or two while it loads. When you come back, the video continues from the same spot. A playlist keeps going with the screen off too: the next clips play one after another, and when you come back you see the one it stopped at.

## Views

In the Orbit feed, the number beside the eye icon shows how many views a video has. Open the post to see the exact count. For live streams, the number shows how many people are watching now and updates once a minute while the post is open.

While a clip plays, the player tells the video server every 30 seconds how far you have watched — as the player of the earlier Bastyon app did. From these reports the server counts views, viewers, watch time, retention and countries, and the author sees them in the [“Media studio”](media-studio.md#statistics). The server counts a view from one address once.

The first report goes after 5 seconds of playback: a clip that flashed by while you scrolled the feed does not count as a view. Nothing is reported while paused. If the server is overloaded or the connection drops, the player tries again with the next report. With Tor, the reports go through Tor.

## With Tor

If [Tor](tor.md) is on, the player asks before starting: **“Video will bypass Tor”**. The PeerTube server will see your IP address, while node requests and the chat stay in Tor. Click **“Watch bypassing Tor”** if you agree.

## If a video does not play

The player works around some failures by itself, without a message:

- **the clip’s server is shut down.** The network retires old video servers and keeps their clips in an archive. The player takes the clip from there; the link in the post stays the same;
- **the clip does not load in parts** or stops in the middle. Within a few seconds the player switches to the whole file of the same clip and continues from the same second.

If that does not help either, the player says what happened, with a **“Retry”** button under the message:

- **“Video not found on this node”** — the clip was removed from the server or is unavailable;
- **“Video is taking too long to load”** or **“Network error while loading video”** — a poor connection or a busy server: try again later. If your connection is always slow, pick a lower quality in the player, 144p for example — it will be remembered;
- the clip was uploaded just now — the server is still preparing it for playback. Wait a few minutes and click **“Retry”**.

More in [Images or videos do not show](media-problems.md).

## See also

- [Video and audio](video.md)
- [Keyboard shortcuts](keyboard-shortcuts.md)
- [Images or videos do not show](media-problems.md)

## Where the video comes from

Open the player settings and select "Playback statistics". "Loading now" shows where media segments arrived from in the last five seconds. "No download" is normal while playing buffered video. The panel shows how much came from the server and peers, and how much you uploaded during this viewing session. Native HLS and MP4 report the source but do not expose transfer counters.

In Orbit, enable "Show source on video" in the same menu to see the source in the upper left corner while the player controls are visible. Select the source to open the statistics. The indicator is hidden by default. Your choice applies to all videos on this device.

Sharing starts automatically for public PeerTube recordings that support P2P. If no peer has a segment, the player requests it from the server immediately. If a peer times out after two seconds or the segment fails verification, the player requests that segment from the server. Other viewers may see your IP address. Sharing is disabled with Tor, offline playback and live streams. A connected peer may be idle. Watch the byte counters to see actual transfers.
