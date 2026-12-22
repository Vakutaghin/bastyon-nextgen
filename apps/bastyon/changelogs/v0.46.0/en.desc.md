# v0.46.0 - chat mentions, Mesh delivery and feed filters

In Classic and Orbit, you can now show only unread chats and jump to the message that mentioned you. If switching designs is temporarily unavailable, the app explains why.

## Messenger

- Select the @ icon next to a group to jump to your latest unread mention. Choose "Mentions only" in the group menu to limit notifications.
- The "Unread" filter shows chats and channels with new messages. Invitations stay in their own section.
- On slow connections, the app allows more time to sign in before accepting an invitation. If the server asks you to wait, the app retries automatically.
- If sign-in fails, select "Copy for support" to copy the step, error code, app version, platform and time. You decide who to share this information with.

## Mesh

- When retrieving deferred Reticulum messages, the app acknowledges receipt to the delivery node after saving the messages on your device. If prompted, update the Mesh module before syncing.
- If a connection drops and delivery is uncertain, the app warns you that retrying could send a duplicate.
- Fixed local Reticulum connection drops on macOS and loading of long Meshtastic node lists over Bluetooth.

## Feed and interface

- Choose "All tags" to see posts that include every selected tag. Choose "Any tag" for a broader feed.
- The Orbit feed shows view counts for videos and current viewer counts for live streams.
- If network confirmation is holding up a design switch, select the hourglass in the header to check the status. Once confirmed, select Orbit or Classic again.

## Wallet, payouts and connectivity

- The monetization page in Classic and Orbit shows your latest payout and payout history. The total includes your share of the transactions loaded so far.
- Fixed issues saving wallet protection settings across tabs and when storage fails. Keep your 12 recovery words in a separate safe place.
- The app checks available proxies again after a connection failure. Automatic selection can use a server again once it recovers.
