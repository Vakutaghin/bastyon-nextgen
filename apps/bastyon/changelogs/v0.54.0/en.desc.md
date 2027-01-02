# v0.54.0 - Bastyon TV, audiobook chapters and IPFS download recovery

The first Bastyon TV build is available for Android TV and Google TV. NextGen also gets new player controls, article editing tools and connection diagnostics.

## Bastyon TV

- Install the separate `Bastyon-TV-0.54.0.apk` alongside NextGen to try the first TV preview.
- Browse Top picks, Latest, Search, Favorites and History with the remote. Press OK to pause, use left and right to seek by 10 seconds and press Back to return to the selected video.
- TV runs in guest mode with direct connections and no Tor. History and favorites stay on the TV and are visible to anyone using the app.

## Audiobooks and video

- Jump to a timestamp, browse chapters, save bookmarks, set a sleep timer and resume long recordings. Tap the time beside a long audio track in chat to seek.
- View counts and download options appear below videos. You can keep playback controls visible.
- On Android, improved queue handoff after background playback and landscape rendering on older devices.

## Files and connectivity

- After a Wi-Fi transfer stalls, IPFS looks for the local source again and requests missing blocks. This also works for private files. Content verification stays enabled.
- Improved node selection, blockchain connectivity checks, audio call relay selection and recovery. Fixed handling of Reticulum announcements for LXMF messaging.
- In the support chat, preview a diagnostic report below the last message, test connectivity and confirm before sending the file. The report excludes keys and conversations. Support can still see your profile in the chat.

## Articles, interface and Barteron

- Add an article cover, import Markdown and preview the article before publishing.
- Updated dropdowns in Classic and Orbit. Your own post rating is easier to identify in Orbit.
- Barteron now shows submission progress and errors when renewing multiple listings.
