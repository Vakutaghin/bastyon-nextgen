# v0.49.0 - Mesh map, NomadNet and Codec2 voice messages

Classic and Orbit now share a map of your mesh networks. Reticulum lets you browse and publish NomadNet sites, join RRC rooms and send short voice messages over slow links. On desktop, let the Mesh module update and restart it before going offline. Android includes the module in the APK.

## Reticulum and NomadNet

- Fixed a 15-second delay that could hide a peer when two nodes started together. A propagation node response and a relay echo of your own announce could trigger the delay. If the first path request to the propagation node goes unanswered, the client retries once at the next connection check.
- Added a local TCP server and improved reconnection. Direct Reticulum TCP connections and LAN discovery remain disabled while Tor is on.
- NomadNet supports bookmarks, cached pages, forms and cancellable downloads. Publish pages from My Site and choose who can read them. The site name and address remain visible on the network even with restricted access.
- Choose Codec2 for direct LXMF voice messages if the recipient supports it. RRC rooms require a hub. The hub and room participants can read room messages.

## Radios and map

- Meshtastic adds device settings, channel set import via QR, sensor readings, a network graph and traceroute.
- MeshCore adds radio settings, contact sharing via QR, contact paths and repeater status. Available commands depend on firmware and permissions.
- The map combines Meshtastic nodes and waypoints, MeshCore contacts and LXMF locations. Install the included world overview or import a local PMTiles region. Opening the map does not request GPS access or send coordinates.

## Chats and posts

- On Android, radios and Reticulum share a background service. Disconnecting one network lets the other keep running. Device power settings may still affect delivery while the screen is off.
- Fixed cancellation of long Mesh history exports and account checks when switching profiles. Mesh history stays on the device when internet access returns.
- The Orbit post editor now has a persistent background and more padding around the text.

## Field testing

Start two nodes on the same network and send a message in each direction. Repeat with a propagation node selected. If you see a delay, report the time to discover the peer and receive the first message, OS, module version, radio model and firmware, connection type and Tor status. Leave out keys, chat contents and coordinates.
