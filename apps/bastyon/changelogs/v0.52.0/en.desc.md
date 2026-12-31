# v0.52.0 - more reliable connections and fallback routes through Tor

When a proxy responds to a ping but cannot load posts, Auto mode looks for a working node. On desktop and Android, this now works through Tor too.

## Feed and notifications

- You can start reading as soon as the first suitable node responds. Checks continue in the background. While offline or waiting for Tor, the app can show a saved feed with its timestamp.
- Ordinary reads have a total time limit of 15 seconds without Tor or 45 seconds once Tor is ready. The app checks available routes again when the network changes.
- If notifications stop arriving, Bastyon checks the subscription, tries another server and requests missed events.

## Tor and chat

- Auto mode can receive public data and notifications from nodes through Tor. If Tor fails, these requests never fall back to a direct connection. Checking wallet coins and broadcasting transactions with Tor enabled still require a proxy reachable through Tor.
- The app waits longer while Tor is making progress. On desktop you can install a matching Tor Expert Bundle archive from a local file in Tor module settings. Bastyon verifies the checksum before installation.
- Support reports show separate information about blockchain connectivity, notifications, chat server availability, login and media requests.
- Fixed an Android issue where the keyboard could collapse the conversation and push the message box up against the chat header.

## Wallet

- When using nodes, Bastyon requires two matching replies for the list of coins. The wallet warns you if only one node answers or the replies disagree. If a balance was already loaded in the open tab, the warning includes that amount and its timestamp.
- If the connection drops after broadcasting a transaction, Bastyon checks its ID without automatically sending it again.
