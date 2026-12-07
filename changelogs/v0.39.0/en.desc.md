# v0.39.0 — video sharing between viewers and a chat message menu

When you watch a public PeerTube recording, other viewers can supply parts of the video. The player settings show how much data came from viewers and how much came from the server.

## Video

- Sharing starts automatically for compatible recordings. Other peers may see your IP address. With Tor enabled, the player uses the server. On connections the device identifies as cellular, the player can receive video from peers and keeps uploads off.
- If no peer has a segment, the player requests it from the server immediately. If a peer takes more than two seconds or the data fails verification, the player fetches the same segment from the server and keeps your place.
- Open the player settings and select "Playback statistics" to see the source of recent downloads, the amount of data received and uploaded, and the number of connected peers.

## Chats and notifications

- Right-click a message or press and hold it on a touchscreen to reply, react, copy text or a link, or select the message.
- Post cards in chats now have a button to copy the link. Article previews show the article text.
- Emoji are grouped by section in chats, comments and the post editor. Recently used emoji appear first.
- You can hide all notifications at once or just those in the selected section.
