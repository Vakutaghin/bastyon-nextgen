# v0.53.0 - More reliable messaging and video playback

Classic and Orbit handle interrupted message delivery and PeerTube playback failures more reliably. This release also fixes video playback when returning from the background on Android.

## Messages and attachments

- If the server accepts a message but its reply gets lost, Bastyon checks the outbox against chat history to reduce duplicate sends. If delivery is uncertain on another device, the app asks before retrying.
- Pending operations stay tied to the original session when you switch accounts. Retrying an encrypted message after a change in chat membership or settings will never send it as plain text.
- Bastyon checks recipient keys before uploading a private attachment. Retrying a download cancels the previous request. Downloads stay active while data keeps arriving.
- Fixed chat startup stalls and sign-in retries after the server rejects a token. Turning off persistent storage of decrypted messages clears saved chat previews.

## Video and PeerTube

- If an archive returns an error instead of video details, the player continues looking for another source. It skips empty playlist entries.
- When HLS fails, the player limits retries and uses the latest quality selection when switching to an available MP4. You can retry if playback stalls after loading MP4 metadata.
- Starting a new video stops segment downloads for the previous one, including in picture-in-picture mode. On Android, returning from the background no longer applies the old playback position to a new queue.
- On slow connections, automatic quality limits for portrait videos use the shorter side of the frame.

## Peer-to-peer video

- If a temporary error prevents loading the hash table, Bastyon retries in the background. Playback continues over HTTP.
- Improved handling of tracker addresses and mirrored files. Segments received from peers are checked against SHA-256 hashes. Enabling Tor stops peer exchange and cancels scheduled P2P retries.
