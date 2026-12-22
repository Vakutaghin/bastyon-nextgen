---
keywords:
  - chat
  - new chat
  - conversation
  - group chat
  - group members
  - leave group
  - mute notifications
  - pin a chat
  - pinned chats
  - unread counter
  - unread chats
  - edited message
  - edited
  - search in chat
  - search all chats
  - messages from a member
  - jump to date
  - calendar
  - find a message
  - find a chat
  - find a person
  - online
  - typing
  - recording a voice message
  - privacy
  - delete conversation
  - contact profile
  - incoming filter
  - hidden chats
  - chat spam
---

# Chats

How to start a conversation, find a chat or a message, see a group’s members, mute notifications, delete a conversation, hide someone’s messages or keep chats from random people out of the way.

## If you cannot sign in to the messenger

The chat list can load from your device. Wait for a connection before accepting or declining an invitation. If an error appears at the top, select **Retry**. When the server asks you to wait, the app retries automatically.

If the error persists, select **Copy for support** and share the line with support. It includes the stage and error code, app version, platform and time in UTC. The button only copies text. Keep your keys, recovery phrase and chat screenshots private.

## Audio calls

In a direct chat, tap the phone icon next to the person's name and choose "Request calls". This gives them permission to call you. Once they agree, tapping the highlighted phone icon starts a call immediately.

Open a call request directly from the chat list. If you revoked permission and your contact still allows calls, choose "Allow calls again". You can call each other immediately. This does not start a call.

While the block list is loading, calls are temporarily unavailable. The app retries automatically. To check again now, tap the phone icon and choose "Retry".

If both people dial at the same time in the same chat, the call connects without another tap. During a conversation the panel shows the name of another caller. Finish the current call to answer the second one if it is still ringing.

If one device is busy or cannot answer, NextGen callers can wait for another device to answer. If you denied microphone access, restore permission in system settings and choose "Retry" while the call is still available. Stop dictating or finish recording your voice message before answering.

A clock on the phone icon means you are waiting for a reply. A dot means the other person has requested permission. Tap the phone and choose "Allow calls" or "Decline".

To revoke permission, open the three-dot menu in the chat header and choose "Call access".

If only some changes were saved, the dialog shows whether your permission is active. Choose "Retry" to send the missing data. If permission changed on another device, open "Call access" again.

An incoming call appears over the open app. Choose "Answer" to turn on the microphone. During a call you can switch pages, mute the microphone or hang up. The panel offers an output selector on supported browsers. If the selected headset disconnects, audio returns to the system default.

To see incoming calls in a background tab, enable "Browser notifications" in notification settings and allow notifications in the browser. The notification says "Incoming call" while the call is ringing. Click it to return to the panel and answer or decline. In the desktop app the same setting draws attention to the app icon. Muted chats show the incoming call in the app only.

On Android 12 and later, "Audio output" shows the device currently carrying the call. Choose the earpiece, speakerphone or a connected headset. Without a headset, calls start on the earpiece if one is available. Earlier Android versions offer system output and speakerphone.

You can mute or unmute on the collapsed panel, including while reconnecting. If the other person did not receive your microphone status, the button still shows the action available on your device. If your microphone disconnects, choose "Reconnect microphone". A muted microphone stays muted after reconnection.

When Android switches audio to a phone call, Bastyon puts your conversation on hold. The other participant can no longer hear you, and their audio is muted on your phone. After you decline or end the phone call, the Bastyon conversation resumes if the other participant is still connected. A microphone you muted yourself stays muted.

On Android you can turn the screen off after answering or starting a call. Tap the ongoing call notification to return to the panel. To see incoming calls while Bastyon is running in the background and receiving messages, enable "Incoming call notifications" in notification settings and allow notifications in Android. The lock screen shows "Incoming call". Open the app to answer.

Expand "Direct" or "Via TURN" to see the sending and receiving paths. Each TURN connection is labelled with the person using it. Both connections can use the same server. The panel shows "Route unknown" if there is too little information to determine the path. For example, your device might be unable to tell if the other person is using TURN. Enabling Tor ends the current call.

If you are signed in on multiple devices and answer on one, the others stop ringing as soon as they receive the answer. If the connection drops during a call, the app tries to restore audio. You can check the current route in the call panel once the connection returns.

The three-dot menu shows "Call history" when the loaded conversation contains calls. The list shows the date, direction and outcome. Open the latest missed incoming call from the chat list. "No answer" means you placed the call. Load earlier chat messages to fill gaps in the history. An answer alone does not confirm a connection. Duration is available for connected calls among the last 100 calls across all chats on this device during the current session.

Hanging up stops the microphone immediately. If the app cannot deliver the hangup after retrying, the panel displays a warning.

Choose "Export conversation" in the same menu to save messages or attachments for a date range.

## Starting a chat

You start a conversation with someone from their profile — the **“Start chat”** button — or with the chat button next to their name in a post header. A card with the person opens: name, reputation, followers and following, and a field for the first message. The other person gets the chat only once you send it: a single press of the button used to leave them an empty chat. If they have not published their encryption keys yet, the app says so and the text stays in the field. You can also write to someone who has never opened chats: the message waits for them. The first message goes out once the chat server confirms the other person is invited, usually within a second. If the server does not answer, the app says it could not create the chat, the text stays in the field, and you can send it again.

You can find a person right in the messenger — with the magnifier above the chat list, see [below](#find-a-chat-a-person-or-a-message) — or by name with [search](search.md).

## Invitations <!-- #invites -->

Select **Invitations** above the chat list to see direct and group invitations awaiting your response. The count includes invitations you have already viewed. Opening one from this list lets you choose **Accept** or **Decline**, even when automatic acceptance is enabled.

Right after launch, the app may show an invitation from the saved chat list. When you choose "Accept" or "Decline", the app reconnects if needed and checks the invitation with the server. If the connection fails, try again when you are back online.

If someone new writes to you, the chat with them appears in the list by itself, labelled **“Invitation to chat”** (for a group, with the name of who invited you) and with the time of the invitation. Open it and a card appears: who invites you, with **“Accept”** and **“Decline”** buttons. Until you accept, you do not join the chat: messages do not load, and the person who invited you does not see that you opened it. A declined invitation disappears from the list. If the person who invited you has already left the chat, you can no longer join — the card then has **“Remove from list”**.

If you want a chat to open right away, as in the previous Bastyon, turn on **“Settings”** → **“Chats”** → **“Accept chat invitations right away”**. An opened invitation is then accepted by itself and you see the conversation. The person who invited you will see that you joined. If accepting fails — say, the connection dropped — the usual card shows. The setting applies to all your devices: it is stored on the chat server with your account.

Unknown people who write to you can be hidden from the list — see [Incoming filter](#incoming-filter).

## Why a chat has no messages

In an empty chat and at the start of a conversation the app says what it knows:

- who created the chat and when;
- **“There are no messages in this chat.”** — for example, the other person opened a chat with you in an earlier version of the app and never wrote anything;
- “Messages before such-and-such date were deleted from the server” — the chat server does not keep conversations forever and erased the old ones. The app learns this from read receipts: they are still there, while the messages they point to are gone from the server. To keep old messages, save the chat on the device — see [Chats saved on this device](chat-archive.md);
- how long messages are kept, if the chat has such a setting;
- **“Could not load the chat history.”** with details and a **“Retry”** button — a connection or server failure, not a deletion.

Messages people deleted stay in the conversation as a mark: **“You deleted a message”** or “… deleted a message” with the time of deletion. A message that could not be decrypted reads **“Could not decrypt the message”**.

If the other person edits their message in the previous Bastyon or in forta.chat, it changes in place and **“edited”** appears next to the time. Hover over it to see when it was edited. An edit does not count as a new message: it makes no sound and is not added to unread. You cannot edit your own messages in this app yet.

## The chat list

An `@` next to a group means someone mentioned you in an unread message. It also appears in muted groups. The app checks messages already loaded and readable on this device. Tap @ to jump to the most recent unread mention. The message is briefly highlighted. The mark disappears when you read the mention.

The gear above the list, next to the magnifier, opens **“Settings”** → **“Chats”**.

Each chat shows the other person’s name and avatar, the start of the last message (**“You:”** if you wrote it), the time and the number of unread messages.

The number on the chats icon in the header, on the round button at the bottom and on the app icon is how many chats have unread messages, not how many messages they hold. An invitation counts as a chat with a new message. Muted chats and chats hidden by the incoming filter are not counted. If only some sections of the list are selected, unread chats in the others show as a number on their buttons.

A group stands out at once: a people icon before its name, the group picture or a mosaic of members’ avatars with a badge in the corner instead of an avatar, and the sender’s name before the last message.

**"Unread"** lists personal chats and groups with new messages, including muted chats, plus channels with new posts. The number on the button counts these rows. Pending invitations have a separate **"Invitations"** filter.

Choose **"All"** to return to the full list. You can combine **"Personal"**, **"Groups"** and **"Channels"**. Groups also include [Mesh](mesh.md) rooms and radio channels. [Channels](channels.md) show posts by authors you follow in the messenger. Your selection is saved on this device.

The three-dot button on a chat:

- **“Pin”** — the chat moves to the top of the list and stays there even when new messages arrive in other chats. Handy for the people you write to most. A pinned chat shows a pin on the right while it has nothing new. The most recently pinned chat goes above the other pinned ones. **“Unpin”** puts the chat back in its place by the time of the last message. Pinning is stored on the chat server and applies on all your devices with this app. The previous Bastyon app does not show pinned chats. Channels, invitations and radio network chats cannot be pinned.
- **“Members”** — groups only: opens the group window, see [below](#group-chats).
- **“Save on this device”** — keep this chat on the device so it stays when the server deletes it. The app asks again. **“Stop saving on this device”** turns it back off, see [Chats saved on this device](chat-archive.md).
- **"Mentions only"** is available in the group menu and group details. NextGen plays a sound and shows an allowed notification when someone selects you using @. Typing just your name does not trigger an alert. The group counts toward the app badge only when you have an unread mention. Choose **"All messages"** in the group menu to restore regular alerts. The preference syncs across NextGen clients. The app needs to receive and decrypt the message to detect a mention.
- **“Mute notifications”** — the chat stops making sounds and sending notifications. A crossed-out bell appears next to the name, the unread count turns grey, and if the server sent no count, a grey dot takes its place. **“Unmute notifications”** puts it back. The setting is kept on the chat server, so it applies on all your devices and in the previous Bastyon app.
- **“Move to hidden”** — private chats and invitations: the incoming filter hides the chat, see [below](#incoming-filter).
- **“Delete dialog”** — the app asks again: **“Delete dialog?”** You leave the conversation, and it disappears from your list. The other person keeps it, and if either of you starts a chat again, it will be a new conversation. The copy of the chat saved on this device, if any, is deleted with it.
- **“Leave group”** — what groups have instead of deleting. You leave the group and stop receiving its messages. You can return to a private group only with a new invitation.

## Find a chat, a person or a message

The magnifier in the messenger header, next to the cross, opens a search field above the list. As you type, three sections appear below:

- **“Chats and groups”** — your conversations, groups and channels whose name contains what you typed, up to five. Those whose name starts with it come first. All chats are searched, whichever switch is on;
- **“People on Bastyon”** — network accounts with that name. The app searches from two letters and once you pause typing; while it searches, a spinner turns in the field. Three are shown first; “Show all” opens the rest, up to fifteen;
- **“Messages”** — messages from all chats with those words, newest first. Each shows the chat, the date, who wrote it and the words in their context, with the match highlighted. Words are matched as [in a conversation](#search): by the start of a word, ignoring case. Twenty are shown first, then **“Show more”**.

Tap a chat to open it, or a person to open your conversation with them: the existing one or a new one, as with the **“Start chat”** button. Tap a message to open the chat right at it, with the same words already in the conversation search: the arrows take you to the other matches in that chat. The results stay, so you can come back to them. **Enter** opens the first result. To close the search, use the cross in the field, **Esc** or the magnifier again.

The server cannot search encrypted conversations, so messages are searched among the ones on this device: chats opened this time, the latest messages of every chat, and the saved history if saving chats is on — see [Chats saved on this device](chat-archive.md). While the app reads it, the line under the section says **“Searching messages on this device…”**. To search a chat’s whole history on the server, use the [conversation search](#search) inside the chat.

## The other person’s profile

The avatar and name in the header of an open chat lead to the other person’s profile. In the conversation, the avatar next to a message does the same — that is how you open any member’s profile in a group chat.

On a computer the chat window stays open and the profile opens beneath it. On a phone the chat closes; to get back, press **“Start chat”** in the profile — it opens the same conversation.

A group has its name and member count in the header instead of a profile link; they open the group window. A chat over the radio network ([Mesh](mesh.md)) has no link: it has no Bastyon profile.

## Search <!-- #search -->

Tap the magnifying glass next to the person's name and type in the "Search in conversation" field. The latest match appears in the middle of the conversation with the matching words highlighted. The counter on the right shows how many results were found. Use the X in the search bar to close it.

- **Enter** or the **up** arrow — the next match, earlier; **Shift+Enter** or the **down** arrow — back.
- The start of a word is matched: “hel” finds “Hello”. Case does not matter. Several words find messages that contain all of them, in any order. For files and voice messages the name is searched.
- **Esc** clears the search. If the match was far up, the **↓** button at the bottom right takes you back to the latest messages.

**Messages from a member.** In a group there is a button with a person next to the search field. It opens the list of members, and the field searches them by name. Tap the one you need — or pick them with the arrows and press **Enter**. The field then shows “From: name”: with no words you see all their messages, with words only their messages that contain them. The cross next to the name, or **Backspace** in an empty field, searches everyone again.

**Jump to date.** The calendar button next to the search field opens a calendar. Pick a day and the conversation scrolls to its first message, briefly highlighted. If that day is not loaded yet, the app loads the history: the line under the field says which date it is going to, with **“Stop”**. A day after the last message takes you to the last one, a day before the conversation began — to the earliest one there is.

Not only what is already loaded is searched. The conversation is encrypted and the server cannot search it, so the app pages back through the history on the server and decrypts it itself. While it does, the line under the field says how far back it has checked, and the count has a plus: “3 of 12+”. **“Stop”** stops it, **“Search further”** continues. What has been read stays while the chat is open, so the next search is instant.

The server keeps messages for three months. Older ones are found only if saving chats on this device is on: the saved copy is searched too — see [Chats on this device](chat-archive.md).

## Group chats

Groups created in the previous Bastyon app work here too: you can read and write in them.

Press the group name in the header of an open chat to open **“About the group”**: the description, the member count, the **“Mute notifications”** and **“Leave group”** buttons and the member list. Admins and moderators come first, people who have not accepted the invitation yet come last. A large group has a **“Find a member”** field above the list. The **“Members”** item in the group’s menu in the chat list opens the same window.

For each member in the list:

- the name and avatar lead to their profile;
- **“Message privately”** opens your private chat with them, or a card to start one if there is none yet;
- **“Hide messages”** — you stop seeing their messages, as with the ⊘ button in a private chat.

This app cannot yet create groups, invite or remove members. PKOIN can be sent only in private chats.

Group messages use a simpler encryption scheme than private ones — see [Message encryption](chat-encryption.md).

## What the other person sees about you <!-- #privacy -->

In **“Settings”** → **“Chats”** → **“Privacy”**:

- **“Show that I’m online”** — off by default, as in the previous Bastyon. Turn it on, and people on Bastyon NextGen see **“online”** or “last seen 5 minutes ago” under your name in the chat header. It works both ways: while it is off for you, you don’t see this for others either. After you turn it off, your status disappears for others within a minute;
- **“Show that I’m typing”** — the other person sees “Anna is typing…” while you write a message. On by default;
- **“Show that I’m recording a voice message”** — the other person on Bastyon NextGen sees “Anna is recording a voice message…” while you hold the microphone button. On by default.

The setting is shared by all your devices: it is kept on the chat server with your account. The previous Bastyon app shows neither “online” nor “recording a voice message”.

## Incoming filter <!-- #screen -->

To keep chats from strangers and random people out of the way, you can hide them from the list. The filter works on this device only: neither the other person nor the chat server knows about it.

In **“Settings”** → **“Chats”** → **“Incoming filter”**:

- **“Hide reputation below”** — a threshold and a switch. A new account has reputation 0; ratings of posts and comments raise it;
- **“Verified”**, **“Moderator”**, **“Shark”** — for each status: **“Any”**, **“Hide”** (hide those who have it) or **“Only with it”** (hide those who don’t). If **“Only with it”** is chosen for several statuses, any one of them is enough. What the statuses mean is in [Account badges](account-badges.md);
- **“People”** — a field for a nickname or address and a **“Hide”** button. Below is the list: each person is **“Hidden”** (always hide) or **“Shown”** (always show, whatever the rules say); the cross removes them from the list.

The filter looks at whoever writes: in a private chat, at the other person; in an invitation, at whoever invited you, to a group too. Rules never hide chats you started, only your own choice does. Groups you have joined, channels and radio network chats are left alone.

A hidden chat makes no sound, sends no notifications and is not counted in the unread number on the chats icon and the app icon. Above the list, next to the magnifier, an eye appears with a number: how many hidden chats have something new. The eye opens a menu:

- **“Don’t show hidden chats”** — the usual list, the default;
- **“Show them with all chats”** — hidden chats in the list, with a crossed-out eye and the reason by their name;
- **“Hidden chats only”** — only the hidden ones;
- **“Hidden chats…”** — a window with all hidden chats: why each is hidden, how many new messages, **“Open”** and **“Bring back”** buttons;
- **“Filter rules”** — goes to the settings, straight to this section.

The choice stays until the app restarts or you switch accounts. If everything in the chosen section is hidden, the empty list has a **“Show”** button.

In the three-dot menu of a private chat or an invitation:

- **“Move to hidden”** — the person goes to the **“People”** list as **“Hidden”**;
- **“Unhide”** — on a hidden chat. If you hid it, the person leaves the list; if a rule did, they are marked **“Shown”**.

## An unpleasant contact

- In a direct chat, open the three-dot menu in the chat header and select "Block user". You can block someone in chats or also on Bastyon. You can also remove the conversation for yourself. In a group, hide individual members in "About the group".
- **“Block”** in the person’s profile goes further: it removes them from your feeds and from the chat.

More in [Blocking](blocking.md).

## See also

- [Channels](channels.md)
- [Messages](messages.md)
- [Blocking](blocking.md)
- [Messenger](messenger.md)
