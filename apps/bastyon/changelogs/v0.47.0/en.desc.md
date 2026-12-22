# v0.47.0 - Tor connections and chat sign-in

On Android and desktop, Bastyon checks your saved Tor setting at startup. When Tor is enabled, node requests and chat sign-in wait up to two minutes for Tor to connect. If the connection fails, these requests never fall back to a direct connection.

## Messenger and connectivity

- The chat server timeout now starts after the app selects a route. Sign-in requests over Tor have up to one minute for a response.
- Once Tor connects, Bastyon retries pending chat sign-in and respects any delay requested by the server.
- If Tor loses its connection, the app tries to reconnect. Open the Tor menu to see progress, check the error or select "Retry".
- If chat still won't open, select "Copy for support" in Messenger. The chat server may be unavailable even when Tor is connected.

## Bridges and images

- When you add custom bridges, the app shows how many lines it accepted and skipped. If none are valid, your previous connection method stays in place.
- When the connection returns, the app retries loading visible photos, avatars and video thumbnails.

## Switching connections

- Save your work in mini apps before switching connections. A switch ends the mini app session and clears temporary permissions.
- On desktop, playing video or music directly requires your consent again after a switch. On Android, mini apps wait for the WebView to confirm its proxy settings.
- If you switched connections while sending a payment, post or message, check the result before sending it again.
