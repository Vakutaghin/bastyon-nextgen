---
keywords: [post editor, post text, emoji, mention, tags, hashtag, draft, link, link preview]
---

# The post editor

Text, emoji, mentions, links and tags: everything in the new post window.

## Text

Write right in the **“What's on your mind?”** field — it has no frame and grows as you type. You can paste an image into the text from the clipboard or drag it into the window.

Under the text there is a tags line, and below it a toolbar: **“Add images”**, **“Upload video or audio”**, **“Poll”**, **“Emoji”**, and in the desktop app the [voice input](voice-input.md) button. Images and your own video or audio do not share a post: while one is attached, the button for the other is hidden. On the right of the toolbar there is a line like “Everyone · English · Right away”: that is the visibility, language and publishing time — click it to change them, see [Visibility, language and publishing time](post-settings.md).

**“Emoji”** opens them by section: smileys, people, nature, food, places, activities, objects, symbols, flags, with recent ones first. Comments and chats have the same picker. Windows has no flags: its font draws letters instead.

At the top of the window there is a **“Post”** / **“Article”** switch: a long text with headings and images between paragraphs is easier to write as an [article](articles.md).

Copy a `.md` or `.markdown` file and paste it into the text field, or drop it there. A post keeps the original Markdown characters. To format headings and lists, switch to **"Article"** before pasting.

A post's length is limited: together with its service fields it has to fit into about 60,000 characters, an article into 120,000. That is a lot for an ordinary post; if the app says **“The post exceeds the allowed size”**, split the text into several posts or make it an [article](articles.md).

## Mentions

Type `@` — people appear under the field right away: first the people you follow, then those you have already seen in the feed and comments. The first letters of a name narrow the list. From two letters on the app also searches the whole network; while it searches, the list says **“Searching…”**. Only people whose name contains what you typed are suggested.

Pick with the arrow keys and Enter or with the mouse, and `@name` goes into the text. In the published post a mention becomes a link to the profile.

## Links

- **The first link** in the text gets a card with the page's title and image. If you do not want it, click **“Remove link preview”** on the card.
- **A video link** to YouTube, Vimeo or PeerTube turns into an embedded clip.
- **A post that is just a link** will not go through: a link needs at least 30 characters of your own text or an image — **“Add more text to the link”**. This protects against spam.

## Tags

A post cannot be published without tags: you need at least one, and you can add up to fifteen. Click the tag field to see your recent tags followed by popular tags. Start typing to narrow the list. Click a suggestion or select it with the arrow keys and press Enter.

After you successfully submit a post, the app remembers up to 30 recent tags on this device. Each account and post language has its own list. Signing out of all accounts clears the history.

The list stays open after a pick, so you can choose the next one right away. Enter, a comma or a space adds the tag, on a phone too; you do not need to type the hash sign. A typed but unconfirmed word already counts as a tag and goes out with the post. A tag keeps letters of any language, digits and the underscore — `crypto_pkoin` — and capitals become lowercase. Backspace in the empty field removes the last tag, the cross removes any. The right end of the line shows how many of the fifteen tags are set.

You can paste a ready list of tags at once — into the tag field (separated by spaces, commas or line breaks) or right into the post text, with hash signs: `#crypto_pkoin #news`. Hashtags from the text go into the tag field by themselves: pasted ones right away, the one you are typing once you put a space after it or leave the text. A tag removed with the cross does not come back, and if you erase the hashtags from the text, the tags in the field stay. In articles, tags are added in the field only.

Tags help people find the post: categories and feed filters work by them — see [Categories, tags and sorting](feed-filters.md).

## Draft

The app saves your text, tags, images, poll, title, visibility, language, scheduled time and article content. If the scheduled time has passed when you reopen the editor, it resets to "Right away".

The draft keeps uploaded videos and audio tracks, including track titles and order. If you close the editor during an audio upload, select the unfinished files again when you return.

The draft is kept on this device, separately for each account, and is removed when you sign out. After publishing it is cleared by itself.

To start over, use the **“Clear”** button next to **“Publish”**. The app asks **“Clear the draft?”**: the text, tags, images, poll and settings of the post are removed. An uploaded video stays on the video server but leaves the post.

## Publishing

Click **“Publish”**. If something is missing, the button is greyed out, and the line to the left of it tells you what — as soon as the post has anything in it: text, a title, a video, an image or a tag:

- **“A post cannot be empty”**;
- **“Add at least one tag”** or **“Too many tags (maximum 15)”**;
- **“Add more text to the link”**;
- **“Add a title for the video”** — video and audio need a title;
- **“Add a poll question”** or **“A poll needs at least 2 options”**.

If your own video is still uploading, you can click “Publish” anyway: “The post goes out as soon as the video is uploaded. Keep this window open.” appears next to it, and the post goes out by itself — no second click needed. While it waits, the window does not close; changed your mind — **“Don't publish”**. More in [Uploading video and audio](video-upload.md#right-in-a-post).

While the post is being published, a spinner turns on the button and the window is locked: fields, buttons and lists don't respond, and the window can't be closed. The post goes out exactly as it was when you clicked. If publishing fails, the window unlocks and everything you wrote is still there.

If the post was rejected by the network itself, for example because of the daily limit, the app names the reason — see [The network rejected an action](action-rejected.md).

## See also

- [Images in a post](post-images.md)
- [Visibility, language and publishing time](post-settings.md)
- [Uploading video and audio](video-upload.md)
- [Voice input](voice-input.md)
