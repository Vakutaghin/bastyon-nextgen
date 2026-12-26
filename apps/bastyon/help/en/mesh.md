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

## Connect a radio

Account menu → **Mesh networks**. Pick the network tab — **Meshtastic** or **MeshCore** — and a way to connect:

- **USB** — plug the radio in with a cable and choose its port. If the port is missing, click **Refresh**. On Linux you need access to the port: add yourself to the `dialout` group and log in again.
- **Bluetooth** — click **Find radios** and pick yours. If it is not in the list, click **Show all Bluetooth devices**. The system may ask for a PIN: on radios without a screen it is usually `123456`; radios with a screen show it there.
- **Wi-Fi** — enter the radio's address on your local network. The default port is `4403` for Meshtastic and `5000` for MeshCore.

> [!WARNING]
> Over Wi-Fi the app and the radio talk without encryption or a password. On a network that is not yours, connect the radio over USB or Bluetooth.

Android supports Bluetooth, USB via OTG and Wi-Fi. If you deny Bluetooth or USB access, grant permission and reconnect manually. Allow message notifications in Android settings to get alerts in the background. Incoming messages are still saved if you decline.

The radios and Reticulum share one background service. It stops when all radios disconnect and the node stops. Android power restrictions may delay delivery with the screen off. After rebooting your phone, open the app and sign in.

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

## MeshCore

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
- **RNode over USB** — a LoRa board with RNode firmware: radio links without the internet. The frequency and settings must match the network around you.

If the hub was unreachable or the RNode was not plugged in when the node started, the node restarts by itself in a minute, then less often, and picks them up once they appear.

On Android, connect the RNode over USB using an OTG adapter. On first launch, grant access to the device and tap **Start** again.

> [!NOTE]
> **Tor cannot hide a radio signal.** Someone listening can locate the transmitter even if the message is encrypted and you never shared your coordinates. This applies to RNode, Meshtastic and MeshCore.
>
> When you turn on [Tor](tor.md), Bastyon disables Reticulum TCP hubs and local network discovery. Of these three connections, only RNode over USB remains available if connected and supported. With Tor off, a hub sees the IP address you connect from and others on your LAN can discover your node.

### Contacts and propagation node

**Contacts** lists everyone who announced themselves on the network; **Message** opens a chat. You can also write to an address someone gave you.

If the other person is offline, a message can wait for them on a **propagation node** for up to 30 days. Choose a node from the list. Outgoing messages for offline contacts go through it. **Get messages** collects messages addressed to you.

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

A single connected radio with a key is enough to exchange addresses. Open "Mesh addresses" in a direct chat to check the network, address, signature time and source. "Forget on this device" removes the local route. History remains in a separate conversation. Replaying the old binding cannot restore the route.

### Addresses and privacy

Open "Mesh networks" and expand "Addresses and privacy". The list shows the latest known share or withdrawal per contact and network. Filter by name, address, network or local signature date. If a direct chat is available, select "Open chat", then "Mesh addresses". The local list updates as encrypted history loads. Acceptance by an LXMF node or the Matrix server does not prove receipt.

To withdraw an address for one contact, select "Revoke via Matrix" and confirm. Retry if sending is unconfirmed. Once sent, the app waits for a reply. A compatible client removes the route after checking the signature. The recipient may select "Confirm application". Only a signed reply for this withdrawal marks it as confirmed. Older clients may never reply. Other copies of your address and direct radio contact remain possible. Share the address manually to reconnect.

In "Mesh addresses", you can enable a one-time reply next to a contact's address. The next time that contact manually updates the address for the same network in this direct chat, Bastyon sends your address for that network over encrypted Matrix. This is off by default. An attempt consumes the permission. Disconnecting, changing a key, blocking, revoking, forgetting the route or restarting also cancels it. Cancel in the chat or in "Addresses and privacy". Your first LXMF message over a linked route in a session still includes your signed Reticulum return address unless withdrawn.

To restrict incoming LXMF messages, turn on "Only accept known senders". The app accepts verified messages from addresses unambiguously linked through a Matrix direct chat or explicitly allowed. An announcement or first LXMF message alone does not qualify. Enter the 32-character LXMF address and select "Allow" or "Block". You can also block someone in a standalone LXMF chat or under "Mesh addresses" in the linked Bastyon direct chat. If the address uniquely identifies a linked account, the block also covers its new address. Unblock in the list or the chat.

Rules apply to this account on this device. Rejected messages, including those from a propagation node, are discarded without a notification. Unblocking cannot recover them. Blocking preserves existing history and does not cancel transfers already in progress or suppress transport-level receipts.

The composer shows the network and byte count. MeshCore supports text and quotes. Meshtastic can reference packet IDs for replies and reactions. Reticulum supports photos, files and Ogg Opus voice messages. The combined attachment limit is 900000 bytes, with up to 8000 bytes for the caption. After selecting files or finishing a recording, review your caption and press send. If the network changes, the attachment stays in the open conversation until you return to the original route or cancel it. PKOIN transfers are unavailable over mesh.

An LXMF reply includes a reference to the original message and a short excerpt of its text. Bastyon shows the local original when available. Otherwise, the sender's excerpt appears with a `>` prefix. Incoming comments and continuations link to their original message. Formatting markup appears as plain text.

Other apps may show a reaction as a separate message or omit the link to the original. To include a visible excerpt for these readers, choose "Reply" and then "Insert text quote". You can edit or remove the excerpt before sending. Check the text and network, especially after switching back to Matrix.

Before going offline, exchange addresses and open the chat to check that the route was saved. On desktop, install the mesh module in advance. When you launch the app offline, you can open the chat from the saved list and connect your radio afterwards.

If the route is unavailable, the text stays in the input field. Once Matrix reconnects, new messages use the server again. If you selected mesh manually in this chat, switch back using the server button. Restarting the app restores automatic selection.

Retry uses the original mesh node even after you switch to Matrix. The app never forwards a copy to Matrix automatically. A revoked address or a changed binding blocks the retry. Check the address with your contact before sending a new message.

You both need a network in common: a Reticulum node, or radios of the same network within reach. Over a radio a long message goes in parts. Messages sent over the mesh stay on this device only and never reach the server. If the other person has not received your Reticulum address yet, your first message over Reticulum brings it along.

An `lxmf@…` address from Sideband or NomadNet still opens with **Message via Reticulum**, in a separate chat.

### Pictures, files and voice messages

In a Reticulum chat, **Attach** sends a picture or a file; the text in the field goes as its caption. A picture is scaled down before sending, up to 900 KB in total at a time. Attachments work with Sideband and MeshChat. Over radio (RNode) a large attachment takes a long time, so keep them small.

The 🎤 button records a voice message: press it again (■) to send, ✕ to cancel. A recording can be up to two minutes long. Voice messages are sent as Ogg Opus. Bastyon also accepts WebM Opus from MeshChat. If playback is unavailable on your device, you can save the recording as a file. A minute of voice is about 120 KB, three times that on macOS, so keep it short for radio. Sideband voice messages in Codec2 mode arrive only as a 🎤 mark and cannot be played in Bastyon.

### Paper messages

The 🧾 button in a Reticulum chat turns the text in the field into a **paper message**: a QR code and an `lxm://` link encrypted for the other person. Pass them on any way you like — print, photograph, send as text: only they can read it. To open a paper message from someone else (from Bastyon, Sideband or NomadNet), go to the **Reticulum** tab, **Paper message**, and paste the link or scan the QR code.

For a QR code saved in a file, choose "Scan QR", then "Upload image" and select the file.

### Network overview

The **Network** card on the Reticulum tab shows where your node knows the way. You are in the centre of the graph, with your interfaces (hub, local network, RNode) around you. Each address sits on the ring for its number of hops. A far address appears behind the transport node that carries it, usually a hub or a community node. The colour of a dot tells what it is: a contact, a NomadNet node, a propagation node, or an address that has not introduced itself yet. Below is a list of all paths, nearest first, with the interface and when each was last updated. Paths appear when addresses announce themselves or you reach out to them, and they expire over time.

### NomadNet pages

NomadNet nodes publish pages: boards, guides, services. They appear in the **NomadNet** list when they announce themselves on the network; **Open** shows the node's front page. Links lead to other pages of this and other nodes, and a link to an LXMF address opens a chat. Fields on a page are a form: the link next to them sends it. A node that has not announced itself can be opened by its address.

A link to a node's file downloads it: while the file comes in, you see how much has arrived below the list, then the system asks where to save it. Over radio, a file of a few hundred kilobytes takes a long time — keep the app open. If the node does not give out the file, its page with the answer opens instead.

A page comes over an encrypted connection straight from the node. Images and tables are not shown yet.

NomadNet responses are limited to 64 MiB, including metadata and all decompressed segments. Larger transfers are cancelled.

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
- Reticulum works in the app for macOS, Linux, Windows and Android (64-bit ARM, which is nearly every phone). On Windows only hubs and the local network work: RNode over USB does not connect there yet.

## See also

- [Chats](chats.md)
- [Chat encryption](chat-encryption.md)
- [Desktop app](desktop-app.md)
