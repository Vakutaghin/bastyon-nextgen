---
keywords: [mesh, Meshtastic, MeshCore, Reticulum, LXMF, NomadNet, micron, RNode, propagation node, LoRa, radio, without internet, offline chat, companion, region, preset, LongFast, node, node key, channel, channel link, hashtag channel, private channel, mesh networks module]
---

# Chatting over radio (mesh)

In Mesh networks, connect a Meshtastic or MeshCore radio or start a Reticulum node. Reticulum can use TCP, a local network or USB RNode on supported devices. The app remembers your last selected tab per account. A check mark means settings are saved. The dot indicates connection status.

## Finding a conversation

Start Reticulum, find the person in the LXMF contact list, check the destination and choose Write. You can also enter a known address manually. Hubs, propagation nodes and NomadNet pages are separate from personal destinations. An announcement alone does not create an unread message.

Different peers can announce the same name. In a separate LXMF chat, check the full destination before your first send if the recipient is ambiguous or has no verified Bastyon link. Cancelling keeps your text. If the binding changes, select the peer again.

Tor blocks direct TCP connections and LAN discovery in Reticulum to protect your IP address. USB RNode remains available on supported platforms. If you turn off Tor and see the restart prompt, stop and start the node again.

When you have mesh chats or routes, choose All, Bastyon or Mesh in Messages. A linked chat appears under both networks and once in All. This device remembers the filter per account. With Mesh selected, chat names are searched locally. "Matrix sync" refers to the regular messenger.

Long press or right-click a mesh message and confirm **Delete for me** to remove the text and all its attachments from this device. Other participants keep their copies. A transmission already accepted by a radio may finish. Matrix messages in the linked conversation stay intact.

## What it is

A mesh network is made of radios that pass messages to each other along a chain. It needs no internet: a message travels through the air from radio to radio, over kilometres and further. Enthusiasts build such networks in and around cities, and people take them hiking or keep them for times when there is no signal.

Bastyon connects to your radio and shows the chats that go through it in the messenger, like ordinary chats, just marked with the network. You can connect two types of radio.

- **Meshtastic** — the most widespread one. Nodes pass each other's messages on, and direct messages are encrypted with node keys.
- **MeshCore** — messages travel through repeaters along a discovered path instead of going to everyone.

These are different networks: Meshtastic and MeshCore radios cannot hear each other. You can connect one radio of each network at the same time.

## What you need for radio

- The desktop or Android app: a radio can be connected only there (not in a browser or on an iPhone).
- In the desktop app, the mesh networks module, see below. On Android everything is built in.
- A LoRa radio with the firmware of the network you want. Common boards (Heltec, LilyGO, RAK and others) work; the firmware is installed with each project's web flasher.
  - **Meshtastic** — firmware 2.5 or newer (2.7 is best).
  - **MeshCore** — the companion firmware (USB, Bluetooth or Wi-Fi).
- To chat, there have to be other nodes of the same network nearby.

> [!NOTE]
> A radio keeps only one connection. If it is connected to the official app on a phone, Bastyon cannot connect to it — disconnect the phone first.

## The mesh networks module

In the desktop app, radios and Reticulum work through the mesh networks module — a separate program, like [Tor](tor.md) and [the IPFS module](ipfs-module.md). Not everyone needs mesh, so the module is downloaded only when you ask for it: the first time you open the **“Mesh networks”** page, it shows the **“Mesh networks module”** card with a download button — a couple of megabytes. With [Tor](tor.md) on, the module is downloaded through Tor. If **“Start the node when signing in”** is checked for the Reticulum node, the module downloads by itself when you sign in.

The module is updated together with the app: the app downloads the new version by itself and puts it in place the next time the module starts. To remove the module, go to **“Settings”** → **“Modules”** → **“Mesh networks module”** → **“Remove”**. Radios disconnect and the Reticulum node stops, while your chats and settings stay.

Before replacing the module, Bastyon checks the archive and starts the new module to confirm compatibility. If the download stops or the check fails, the previous module stays in place. A completed download can be installed offline at the next start. Linux requires libdbus-1.so.3, provided by the libdbus-1-3 package on Debian and Ubuntu.

## Connect a radio

Account menu → **Mesh networks**. Pick the network tab — **Meshtastic** or **MeshCore** — and a way to connect:

- **USB** — plug the radio in with a cable and choose its port. If the port is missing, click **Refresh**. On Linux you need access to the port: add yourself to the `dialout` group and log in again.
- **Bluetooth** — click **Find radios** and pick yours. If it is not in the list, click **Show all Bluetooth devices**. The system may ask for a PIN: on radios without a screen it is usually `123456`; radios with a screen show it there.
- **Wi-Fi** — enter the radio's address on your local network. The default port is `4403` for Meshtastic and `5000` for MeshCore.

> [!WARNING]
> Over Wi-Fi the app and the radio talk without encryption or a password. On a network that is not yours, connect the radio over USB or Bluetooth.

Android supports Bluetooth, USB via OTG and Wi-Fi. If you deny Bluetooth or USB access, grant permission and reconnect manually. Allow message notifications in Android settings to get alerts in the background. Incoming messages are still saved if you decline.

On Android, **"Keep radios and Reticulum running in the background"** is enabled by default for all accounts on this device. Radios and Reticulum share one service with a silent ongoing notification. It stops when the last connection closes.

Turning the switch off stops the service. Your current connections stay open, but Android can suspend the app in the background. To stop communication, disconnect the radios and stop the node. Radio auto-connect and Reticulum auto-start have separate settings.

Android may delay delivery with the screen off even with this service enabled. After a reboot, unlock the phone, open Bastyon and sign in. If Android stops the app, reopen it.

The app remembers the last radio for each network and account. After connecting, you can enable **Connect on sign-in** for this radio. This is off by default. If a different radio answers at the same address, connect manually and enable the setting again if desired.

After a connection drops the app retries up to four times, waiting 2, 5, 15 and 30 seconds. **Disconnect** cancels retries for this session. Clear the checkbox to disable automatic connection on the next sign-in. If the USB port changes after you reconnect the cable, select the new port manually.

## Meshtastic

### First setup: region and preset

A new Meshtastic radio stays silent until a **region** is chosen: it defines the frequencies and power allowed in your country. Without a region the page shows a warning. Choose your country in **Region** and click **Apply** — the radio restarts and reconnects.

The **preset** sets speed and range. Everyone you want to talk to must use the same one, usually `LongFast`.

The node name is changed there too: other nodes see the long name, and radio screens show the short one (up to 4 characters). The radio also restarts after a name change.

### Nodes and keys

The **Nodes** list shows everyone your radio has heard: the name, how many hops away the node is, when it was heard and its battery. Nodes marked "via the internet (MQTT)" came through an internet gateway, not over the radio.

On Meshtastic radios with PKI, direct messages are encrypted with the recipient's key. Firmware 2.7 with PKI rejects messages sent without a key. Protection may differ on older devices. A node shares its key itself, in its announcements (every few hours). If a node has no key yet (marked **no key**):

- the app asks the node for it when you send;
- you can click **Request key** on the page.

> [!NOTE]
> The firmware answers such requests from the same node at most once every 12 hours. If there is no answer, the key comes with the node's next announcement. The app remembers keys it has already seen and hands them to the radio when the radio has forgotten them.

When a key changes, Bastyon pauses sending and retries to that node. Expand the warning in the chat. Compare the new key with your contact over a separate trusted channel before accepting it. For an address linked to a Bastyon account, you can restore the key from the signed binding on the radio. Sending to that address stays blocked until the radio confirms the key.

### Meshtastic channels

- **Primary channel** usually takes its name from the preset, for example `LongFast`. Anyone can read it by default. If the owner changes the key, access depends on the new key.
- **Private channel** — for your people. Enter a name and click **Create**: a random key is made. The **Link** button copies an invitation link `meshtastic.org/e/#…` that official Meshtastic apps understand too.
- **Add by link** — paste a channel link someone gave you.

A radio holds up to eight channels, the primary one included.

### Additional settings

Open "Node settings" on the connected radio card. Edit one section at a time. Depending on hardware and firmware, you can change the role, hop limit (1-7), position precision per channel, six-digit Bluetooth PIN, power saving, Wi-Fi and telemetry intervals. An interval of 0 uses the firmware default. Older versions may lack a separate telemetry switch. Wait for the acknowledgement and check the values after reconnecting. A timeout leaves the outcome unknown.

- Set precision to 0 to stop sharing position on a channel. At 32 bits channel members can receive exact coordinates. Consider who can read a public channel.
- Configure credentials over USB or a secure paired connection. TCP 4403 has no encryption or password. Wi-Fi may disable Bluetooth. Turning off Wi-Fi here clears the SSID and password on the radio. Settings may cause a restart or be unsupported by your device.

### Channel sets and QR

Paste a link and select "Preview", or open QR and choose an image file or camera. Adding skips matching channels. Check any name shared by two different keys. "Replace all channels" also changes the primary and removes omitted channels. Review the list and save your own set before confirming. If the connection drops during a write, reconnect and check every slot.

LoRa values in the link are shown for comparison. Set the region and preset separately. Newly imported channels have position sharing and MQTT off. The full set QR contains all channel keys. Sharing a secondary channel that inherits its key also discloses the primary key.

### Network and measurements

Expand "Network and measurements" in the node list to see readings from your radio and the selected node. Each metric has its own age. Node database snapshots use last heard time as an approximation. Readings older than one hour are highlighted. TX airtime is the percentage of the last hour spent transmitting.

Arrows point from the sender to the node that heard it. The graph shows up to ten neighbors. The list below shows all reported links for the selected node. Use "Trace route" to check the outbound and return paths. A question mark indicates an unknown node or missing measurement. Requests use airtime.

For Store & Forward, select a storage node and private channel, enter a period of up to one day and click "Request history". Repeat manually after a disconnect. The server must support history and have saved messages. Forwarded direct messages appear in an unverified conversation because the server cannot authenticate the original author.

Received waypoints and up to 100 recent Range Test samples appear below. Distance uses the last known positions of both radios and may include relayed packets. Viewing these results does not transmit coordinates or test packets. Measurements last for the session. Messages remain in chat history.

## MeshCore

### Radio settings

Node settings show the Companion firmware and protocol version. Protocols 13 and 14 support offline regional presets, frequency, bandwidth, SF, CR and transmit power. Check local regulations, board capabilities and network settings before writing to the radio. A failed write may leave some changes in place. Reconnect and check the values.

Enter coordinates manually. To exclude them from future adverts, clear the coordinates checkbox and write to the radio. The stored location stays on the radio. Telemetry permissions remain unchanged. Saving settings does not trigger an advert from Bastyon.

### Contact exchange, paths and repeaters

In Contacts, open "Contact exchange, paths and repeaters". Choose your radio or a contact to show a QR code or copy a link. Both contain a name, type and public key. Paste a link or scan a QR code, verify every key group with the owner over an independent channel and select Add. Conflicting short addresses or different details for the same key block the import. "Share with neighbors" sends the contact's last stored advert over radio. It may include coordinates. The radio may lack that advert after a link import.

Select a contact to see its path. An empty path means direct delivery. An unknown path uses flooding. A question mark indicates a missing or ambiguous prefix. Select a known hop to inspect its own path. Paths are marked potentially stale after a day without a contact update.

Select a repeater and sign in for status, TX queue, sensor readings and tracing where supported. Ask the owner for a password or try an empty field for guest access. Administrators can also query the repeater firmware version. Tracing sends a packet along the known path and back, or checks direct reachability if there is no known path. Local access ends after five minutes, on switching nodes or on disconnect. The repeater owner controls permissions on the device.

### Contacts and announcements

MeshCore nodes learn about each other from announcements: a radio tells its neighbours its name and key. Nodes that announced themselves appear in **Contacts**.

- **Announce to neighbours** — nodes that hear your radio directly will see you.
- **Announce to the whole network** — the announcement goes through repeaters. It takes more airtime, so do not overuse it.

If the radio adds nodes manually or its contact list is full, new nodes appear under "Discovered" — click **Add**. Without a contact, the radio cannot decrypt that node's direct messages.

### MeshCore rooms

A room (room server) is a node that stores messages and hands them to everyone who has logged in — a small forum on the radio. In the contacts it is marked "room".

Click **Log in** and enter the password the room owner gave you; if you have logged in before, you can leave it empty. After that the room opens in the messenger and sends the messages you do not have yet, and new ones keep arriving while the radio is connected. Each message shows its author's name.

A room does not reject a wrong password — it stays silent, and an error appears after a few seconds. Messages to a room are encrypted like MeshCore direct messages; `✓✓` means the room accepted the message.

### MeshCore channels

- **Public** — the shared channel of the network: its key is known to everyone.
- **Hashtag channel** — a topic channel like `#city`. Its key is derived from the name, so it is open too.
- **Private channel** — the key is random; give it to members in person (the **Key** button copies it) or paste a key you were given.

## Reticulum

Reticulum works over LoRa radios running RNode firmware, your local network (LAN) and community hubs on the internet. The app encrypts direct LXMF messages for the recipient. The app holds the decryption keys. Reticulum is available on macOS, Linux, Windows and Android.

### Your node and address

On the **Reticulum** tab click **Start**. The node runs right in the app; while it runs, people can write to you. Your address (32 characters) comes from your account mnemonic: restore the account on another computer and the address is the same. Copy it with the button next to it and give it to the other person.

**Announce** tells the network your address and name, so people find you in their contact lists. Change the name under **Name for others**.

To bring the node up by itself when you sign in, tick **Start the node when signing in**. The node remembers contacts from earlier runs.

### One account on two devices

You can sign in to Bastyon on your phone and computer at the same time. Choose one device to run Reticulum. Both clients have the same LXMF address. If both nodes run, either can announce that address and collect messages. Starting one does not stop the other. Each device keeps its own history.

1. On the old device, open "Mesh networks" and select "Reticulum". If automatic startup is enabled, select "Stop and disable auto-start". Otherwise select "Stop". Wait until "Start" is available. Resolve any warnings about saving settings or stopping the node before switching.
2. Check the incoming message rules and block list on the new device. Open the relevant Bastyon direct chat and let it load the address and withdrawal messages. Until a withdrawal arrives, the other client can still use the old binding. Unsent withdrawals stay on the old device.
3. Start Reticulum on the new device. The node announces the same address when it connects. If your contact cannot find you, wait a few seconds and select "Announce". Select the same propagation node and choose "Get messages". Enable automatic startup only here if desired.

The second device can fetch a message while the propagation node still holds a copy. This does not transfer previously purged messages or direct messages received on the first device. Repeat deliveries within one profile appear only once.

### Interfaces

The node reaches others through interfaces, and several can be on at once:

- **Local network** — finds Reticulum nodes on your Wi-Fi network.
- **Community hub** — a hub address on the internet (TCP); through it, nodes all over the world can hear you. Ask the Reticulum community for one.
- **Local modem**. Select this TCP mode and enter the modem’s local IPv4 address and port. Check that the firmware supports Reticulum TCP (TCPClientInterface, usually port 4242). KISS over TCP or Bluetooth requires a separate adapter.
- **Local TCP server**. Use this option on a trusted network where discovery is unavailable. On the first device, enter the IPv4 address of its own network interface and a free port between 1024 and 65535. Select "Enable server" and start the node. On the second device, add the same address and port as a hub. You can turn off discovery separately.
- **RNode over USB** — a LoRa board with RNode firmware: radio links without the internet. The frequency and settings must match the network around you.

The server is off by default. Once enabled, it accepts up to eight connections without a password each time the node starts. Devices on other private networks with a route to your address may also reach it. Forwarding is disabled. Avoid router port forwarding. Remove the server from the list to disable it. Check the address again after a network change, since a different network can reuse the same IP.

Hubs and modems retry independently. If the server port is busy or your address changes, check the settings and restart the node. If an interface failed to start and none are working, the app retries startup after a minute, then less often.

On Android, connect the RNode over USB using an OTG adapter. On first launch, grant access to the device and tap **Start** again.

> [!NOTE]
> **Tor cannot hide a radio signal.** Someone listening can locate the transmitter even if the message is encrypted and you never shared your coordinates. This applies to RNode, Meshtastic and MeshCore.
>
> When you turn on [Tor](tor.md), Bastyon disables Reticulum hubs, local TCP servers, network modems and local network discovery. Only RNode over USB remains available if connected and supported. With Tor off, a hub sees the IP address you connect from and others on your LAN can discover your node.

### Contacts and propagation node

**Contacts** lists everyone who announced themselves on the network; **Message** opens a chat. You can also write to an address someone gave you.

If the other person is offline, a message can wait for them on a **propagation node** for up to 30 days. Choose a node from the list. Outgoing messages for offline contacts go through it. **Get messages** collects messages addressed to you.

When a contact announces a rotating receive key, Bastyon uses the current key for messages sent through a propagation node. Your contact should collect pending messages on the original device before switching phones or reinstalling their client. A new device with the same address may lack the previous keys.

NextGen confirms receipt after saving a message to your history. During the next sync, it asks the propagation node to remove the confirmed copy. If the connection drops before then, select **Get messages** again. A repeat delivery leaves one copy in your history.

If you see a prompt to update for storage confirmation, update NextGen. On desktop, wait for the mesh networks module to download and restart the app. On Android the module is included in the app. Try **Get messages** again after updating.

The default is **Manual only**. Choose an interval to check when connectivity returns and then every 5, 15, 30 or 60 minutes while Reticulum is running and connected. Repeated reconnections trigger at most one automatic request per minute. Wait for a transfer to finish before retrying or switching nodes. Select **Manual only** to stop automatic checks.

Only LXMF messages with verified signatures appear in the linked Bastyon chat. Messages from a sender whose key is unknown appear in a separate read-only chat labeled "Unverified sender". Older incoming messages without a saved verification result move there as well. Invalid signatures are rejected. Update the desktop module so it can distinguish an unknown key from an invalid signature.

### If the internet goes down

In an ordinary Bastyon chat, **My mesh addresses** in the 📎 menu sends the other person your addresses together with your account's signature: on Reticulum if the node is running, and on MeshCore and Meshtastic if a radio is connected. A MeshCore radio also signs its address itself when its firmware can. Their app checks the signatures and remembers **mesh routes** to you, and their radio adds you as a contact right away. A **Share my addresses** button appears under the message, so the routes can go both ways.

From then on it is one chat:

- While the chat server is reachable, messages go as usual.
- With no internet or the server down, messages go over a mesh network by themselves: over Reticulum first (end-to-end encrypted), otherwise over a connected MeshCore or Meshtastic radio. The bottom of the chat says which network, and such messages carry a 📡 mark.
- Replies over mesh networks arrive in the same chat; there are no separate ones.
- The **Via the mesh** button at the bottom sends over the mesh even while the internet works.

Bastyon combines messages in one conversation on this device. When Matrix reconnects, mesh history stays here. It will not appear on another device through Matrix.

A single connected radio with a key is enough to exchange addresses. Open "Mesh addresses" in a direct chat to check the network, address, signature time and source. "Forget on this device" removes the local route. History remains in a separate conversation. Replaying the old binding cannot restore the route.

### Addresses and privacy

Open "Mesh networks" and expand "Addresses and privacy". The list shows the latest known share or withdrawal per contact and network. Filter by name, address, network or local signature date. If a direct chat is available, select "Open chat", then "Mesh addresses". The local list updates as encrypted history loads. Acceptance by an LXMF node or the Matrix server does not prove receipt.

To withdraw an address for one contact, select "Revoke via Matrix" and confirm. Retry if sending is unconfirmed. Once sent, the app waits for a reply. A compatible client removes the route after checking the signature. The recipient may select "Confirm application". Only a signed reply for this withdrawal marks it as confirmed. Older clients may never reply. Other copies of your address and direct radio contact remain possible. Share the address manually to reconnect.

In "Mesh addresses", you can enable a one-time reply next to a contact's address. The next time that contact manually updates the address for the same network in this direct chat, Bastyon sends your address for that network over encrypted Matrix. This is off by default. An attempt consumes the permission. Disconnecting, changing a key, blocking, revoking, forgetting the route or restarting also cancels it. Cancel in the chat or in "Addresses and privacy". Your first LXMF message over a linked route in a session still includes your signed Reticulum return address unless withdrawn.

To restrict incoming LXMF messages, turn on "Only accept known senders". The app accepts verified messages from addresses unambiguously linked through a Matrix direct chat or explicitly allowed. An announcement or first LXMF message alone does not qualify. Enter the 32-character LXMF address and select "Allow" or "Block". You can also block someone in a standalone LXMF chat or under "Mesh addresses" in the linked Bastyon direct chat. If the address uniquely identifies a linked account, the block also covers its new address. Unblock in the list or the chat.

Rules apply to this account on this device. Rejected messages, including those from a propagation node, are discarded without a notification. Unblocking cannot recover them. Blocking preserves existing history and does not cancel transfers already in progress or suppress transport-level receipts.

The composer shows the network and byte count. MeshCore supports text and quotes. Meshtastic can reference packet IDs for replies and reactions. Reticulum supports photos, files and voice messages in Ogg Opus or Codec2. The combined attachment limit is 900000 bytes, with up to 8000 bytes for the caption. After selecting files or finishing a recording, review your caption and press send. If the network changes, the attachment stays in the open conversation until you return to the original route or cancel it. PKOIN transfers are unavailable over mesh.

An LXMF reply includes a reference to the original message and a short excerpt of its text. Bastyon shows the local original when available. Otherwise, the sender's excerpt appears with a `>` prefix. Incoming comments and continuations link to their original message. Formatting markup appears as plain text.

Other apps may show a reaction as a separate message or omit the link to the original. To include a visible excerpt for these readers, choose "Reply" and then "Insert text quote". You can edit or remove the excerpt before sending. Check the text and network, especially after switching back to Matrix.

Before going offline, exchange addresses and open the chat to check that the route was saved. On desktop, install the mesh module in advance. When you launch the app offline, you can open the chat from the saved list and connect your radio afterwards.

If the route is unavailable, the text stays in the input field. Once Matrix reconnects, new messages use the server again. If you selected mesh manually in this chat, switch back using the server button. Restarting the app restores automatic selection.

Retry uses the original mesh node even after you switch to Matrix. The app never forwards a copy to Matrix automatically. A revoked address or a changed binding blocks the retry. Check the address with your contact before sending a new message.

You both need a network in common: a Reticulum node, or radios of the same network within reach. Over a radio a long message goes in parts. Messages sent over the mesh stay on this device only and never reach the server. If the other person has not received your Reticulum address yet, your first message over Reticulum brings it along.

An `lxmf@…` address from Sideband or NomadNet still opens with **Message via Reticulum**, in a separate chat.

### Pictures, files and voice messages

In a Reticulum chat, **Attach** sends a picture or a file; the text in the field goes as its caption. A picture is scaled down before sending, up to 900 KB in total at a time. Attachments work with Sideband and MeshChat. Over radio (RNode) a large attachment takes a long time, so keep them small.

Press the microphone to record. In a Reticulum chat press stop to send or the cross to cancel. In a personal chat routed over Reticulum the recording goes into the draft first. Recordings are limited to two minutes. The default is Ogg Opus, about 120 KB per minute or more depending on your device. Bastyon also accepts WebM Opus from MeshChat.

For slow links, select Codec2 before recording if the recipient supports it, for example in Sideband. The available modes are 700C, 1200, 1300, 1400, 1600, 2400 and 3200. A minute takes 6 KB at 700C, 18 KB at 2400 or 24 KB at 3200 before transport overhead. Keep messages short on radio. Decoding runs locally when you press play.

The Codec2 selector requires an updated Reticulum module or an updated Android app, Opus recording, Web Audio, WebAssembly and Web Workers. If conversion fails, Bastyon will not send a different format automatically. An unknown mode, incomplete frame or oversized Codec2 recording may leave only a microphone symbol. If the player is unavailable, you can save a received recording as a file.

### Paper messages

The 🧾 button in a Reticulum chat turns the text in the field into a **paper message**: a QR code and an `lxm://` link encrypted for the other person. Pass them on any way you like — print, photograph, send as text: only they can read it. To open a paper message from someone else (from Bastyon, Sideband or NomadNet), go to the **Reticulum** tab, **Paper message**, and paste the link or scan the QR code.

For a QR code saved in a file, choose "Scan QR", then "Upload image" and select the file.

### Network overview

The **Network** card on the Reticulum tab shows where your node knows the way. You are in the centre of the graph, with your interfaces (hub, local network, RNode) around you. Each address sits on the ring for its number of hops. A far address appears behind the transport node that carries it, usually a hub or a community node. The colour of a dot tells what it is: a contact, a NomadNet node, a propagation node, or an address that has not introduced itself yet. Below is a list of all paths, nearest first, with the interface and when each was last updated. Paths appear when addresses announce themselves or you reach out to them, and they expire over time.

### NomadNet pages

In Classic or Orbit, open Mesh, select Reticulum and start the node. In **NomadNet**, search for a site by name or address. Enter the 32 hexadecimal digits of the node address, optionally followed by `:/page/index.mu`. LXMF links open private conversations.

**Sites and privacy.** Bastyon opens sites without identifying you by default. Give a site a local name, mark it as trusted to move it up the list or ignore it. To read restricted content, allow identification in that site's settings and save. Clear the checkbox to revoke access. Consent applies only to that node. The site receives any form data you submit to it.

Micron pages support tables, anchors and collapsible sections. Select Load for an image or a fragment. Automatic loading is optional for each site. Keep it off on slow radio links. Use the link beside the fields to submit a form. Back and Reload open the page without submitting it again.

**Offline reading.** Add a bookmark. While a cached copy is available you can open it from bookmarks or history even after stopping the node. The browser labels saved copies. The cache holds up to 32 pages, usually for an hour and at most one day. Sites can disable caching. Identified pages, forms and form responses are excluded. Clearing history removes the cache and keeps bookmarks. Each account has separate data.

**Files.** Check the file name and free space before confirming. The size may be unknown in advance. The 64 MiB response limit includes metadata and all decompressed segments. You can cancel and retry. Choose a save location once the transfer completes. A site may return a page explaining why access was denied. Keep the app open on slow connections.

### RRC rooms

Under **RRC rooms**, enter a hub address, nickname and room. Links starting with `rrc@` or `rrc://` fill in the details. Once you confirm, the hub sees your Reticulum identity. The hub and room members can read messages. Use the Room key field for protected rooms. Bastyon does not retain this key.

Open the room in the messenger to see local history and unread messages. Use the separate command field on the rooms tab. For example, `/list` requests the directory and `/who lab` lists members of lab. Enable Reconnect to identify to the hub automatically when the node starts. Leave exits one room. Disconnect disables automatic reconnection to the hub. Live chat requires a connection to the hub. Messages sent during an outage may be missed.

### My NomadNet site

Under **My site**, enter a name and Micron source, select files and preview the result. Bastyon serves copies of the selected files. The rest of the directory stays private. You can include up to 24 files of up to 2 MiB each and 4 MiB total. The main page and additional .mu pages are limited to 256 KiB each. Bastyon does not execute server scripts.

Before publishing, choose public access or list Reticulum identity hashes. The name and site address are announced even with restricted access. Update the list and republish to revoke access. Readers can retain copies. The session bulletin board holds up to 50 entries. Changing the access list clears it.

Your node must be running and reachable. Stopping publication, stopping the node, switching accounts or restarting ends sharing. Drafts contain text and settings. Select files again to republish. Android may suspend the app in the background.

## Mesh map

Open the mesh networks page and expand "Mesh map". Opening the map does not request GPS access, send your location or contact a tile server.

- Circles show Meshtastic nodes and waypoints, squares show MeshCore contacts and triangles show LXMF positions. Filter by network. Select a marker or a row below the map. Use the list for overlapping markers. The message button opens a direct chat. For waypoints, check the author's name on the button.
- LXMF requires an updated mesh module or an Android build with telemetry support. Measurements older than a day are marked as outdated. MeshCore uses the advert time. LXMF reports accuracy in meters. Meshtastic reports precision in bits. Missing accuracy means the error is unknown.
- For a relayed position, the signature authenticates the sender of the packet. The reported source is unverified. LXMF positions are cleared when the node stops. Reconnecting the same radio can reload its own contacts.

### Offline map

"Install world overview" adds a small Natural Earth map showing rough land outlines. For a detailed region, choose a local PMTiles v3 archive up to 64 MiB with 256 or 512 pixel PNG tiles. Enter its SHA-256 from a trusted source and select "Verify and install". Check that the license permits offline use.

The app stores one region per account. Cancelling or failing verification keeps the previous region. Removing the map leaves the original file on your device. "Overview" returns to the region center.

### Share coordinates

Choose a recipient and verify the address. Enter latitude and longitude manually and choose the rounding step in degrees. A smaller step reveals more detail. Check the `geo:` preview and select "Send once". This saves a regular message in direct chat history. Check delivery in the chat. Meshtastic requires the node's public key. The radio's own position broadcasts are configured separately.

## Writing

Click **Message** next to a node or contact, or **Open** next to a channel: the chat opens in the messenger. New messages over the radio arrive in the messenger by themselves, with a sound and a notification, like ordinary ones.

Marks on your messages:

- `…` — the message is being sent;
- `✓` — the radio sent it into the air;
- `✓✓` — in a direct chat: the recipient's radio confirmed delivery; in a Meshtastic channel: the message was heard and passed on.

In Meshtastic the radio handles retries. In a direct MeshCore chat the app makes up to four attempts with the same timestamp. If the acknowledgement was lost, your contact may already have the message. The app warns about possible duplicates before a manual retry. Select "Cancel" to check with your contact first. If confirmation arrives while the prompt is open, the app skips the retry.

In Meshtastic you can reply to a message and react to it: the reply and the reaction go over the radio and show up in the official apps. MeshCore has neither.

## Long messages

A radio sends up to 200 bytes at a time in Meshtastic and up to 160 in MeshCore (in a MeshCore channel your name counts too). A Latin letter takes 1 byte, a Cyrillic one 2. The counter next to the input shows what is left. A long message goes out in parts marked like "(1/3)"; one that is too long cannot be sent — shorten it.

Meshtastic accepts at most one message every 2 seconds from the app, so parts of a long message go out with a short pause.

## How private it is

- **Reticulum.** A hub or propagation node can forward an encrypted direct LXMF message without reading its contents. Announcements can reveal your Reticulum address and display name.
- **Meshtastic and MeshCore.** The radio encrypts and decrypts direct messages. It exchanges plain text with the app. Wi-Fi connections to the radio are direct even when Tor is on. Use a trusted network, USB or Bluetooth.
- **Meshtastic direct messages.** Sending with PKI requires the node's public key. If it changes, verify it with your contact. Incoming messages without confirmed public key encryption (PKI) or a known key appear separately with a warning.
- **Channels.** Meshtastic channels with no encryption or a publicly known key are open. In MeshCore, Public and hashtag channels are open. Anyone with the shared key can read a private channel. Share the key or a link containing it only with people you trust. A name in a channel does not prove who wrote a message.
- To exclude a former member, create a new private channel with a random key. Send the invitation privately to each remaining member over a secure connection. Keep the link out of the old channel. Removing a channel from your radio leaves its key on other devices. A relay confirmation does not guarantee that every member received the message.

Check the network at the bottom of the chat before sending. Switching from an [ordinary chat](chat-encryption.md) to radio changes how your message is protected.

## Address conflicts and delivery problems

- If two contacts share the same radio address, automatic routing through it pauses. Confirm the address with both people. Open "Mesh addresses" in the chat and forget the incorrect route. Earlier radio history stays separate to preserve authorship.
- Meshtastic direct messages without confirmed PKI or a node key appear separately with a warning. The sender name is unverified.
- If a message could not be saved to your history, free up space and keep the app open. It will try again in 15 seconds. New message notifications are sent after saving if the message is still unread.
- **A temporary copy is available.** When possible, the app keeps an encrypted copy of incoming MeshCore and Meshtastic messages on your device. After a restart, open the same account. Saving to history, deleting the chat or signing out removes the temporary copy.
- **The message is only in memory.** Copy any important text before closing the app. If there is no space for a temporary copy, closing the app can lose the message.
- For Reticulum messages fetched from a propagation node, the app requests removal of the copy on the next sync after saving to history. If the app closed earlier, select **Get messages** again. Direct messages sent without a propagation node have no such copy.
- If delivery is unknown, check with the recipient before retrying. A manual retry can send a duplicate.
- NextGen distinguishes two separate sends of identical text over MeshCore even within one second. If another client sends identical text twice in the same chat with the same sender and second-level timestamp, it looks like one packet sent twice. Only one entry appears in the history.

## Limitations

- History is kept only in the app: the radio hands a message over and forgets it. While the app is not connected, the radio keeps only the latest incoming messages (up to 32 for Meshtastic, usually 16 for MeshCore) and loses them when switched off.
- Chats are tied to the account and to the radio: another account or another radio has its own.
- Signing out deletes this history from the computer.
- On macOS, Linux and Android (ARM64 and ARM32), connect RNode over USB. On Windows, Reticulum supports hubs and the local network. Tor disables both, leaving Reticulum without a connection on Windows.
- Bastyon supports Bluetooth for MeshCore and Meshtastic. RNode over Bluetooth is currently unavailable.
- The web version of Bastyon cannot connect to a radio, even if your browser supports Web Serial or Web Bluetooth. Use the desktop or Android app to connect a radio.

## See also

- [Chats](chats.md)
- [Chat encryption](chat-encryption.md)
- [Desktop app](desktop-app.md)
