---
keywords: [visibility, subscribers only, registered users only, paid subscribers, post language, scheduled post]
---

# Visibility, language and publishing time

Whom to show a post to, which language it is in and how to schedule it for later.

The settings are folded into a line at the bottom of the new post window, on the right of the toolbar, for example “Everyone · English · Right away”: it shows what is chosen now. Click it to open the fields themselves.

## Visibility

In the **“Visibility”** field, choose who the post is open to:

- **“Everyone”** — everybody, including guests without an account;
- **“Subscribers”** — only people who follow you;
- **“Registered”** — everyone who is signed in;
- **“Paid subscribers”** — only people who took out a paid subscription to you. This option appears once you have set a subscription price — see [Paid subscriptions](paid-subscriptions.md).

Everyone else sees a note instead of the post, for example: "The author opened this post to subscribers only". You see a label over such a post — **“For subscribers”** and the like.

> [!IMPORTANT]
> Visibility is not encryption. The post's text sits on the blockchain in the open, and the apps are what hide it. Anyone who looks at the record in the [blockchain explorer](explorer.md) or in an app that does not check visibility will read the post. Do not publish anything this way that must stay secret.

A [trial account](glossary.md#trial-account) has no choice: **“Trial accounts can only post for everyone”**.

## Language

**“Language”** — the language the post is in. It decides which language's feed the post goes to: readers choose the feed language, usually the language of their interface. By default it is your interface language. Change it if you write in another language.

## Scheduled publishing

**“Schedule post”** — pick a day, then the hour and minute. You cannot pick a time in the past. A hint appears under the field: **“The post will be published at the chosen time”**. An empty field means **“Right away”**; the cross in the field cancels the scheduling.

When you click **“Publish”**, the app sends the transaction to the network immediately. The network can include it in a block once the scheduled time arrives. You cannot change the time after sending the post.

Select the calendar in the header to see **“Scheduled posts”**, with the next post first. Each entry shows the date and time and lets you preview the post. At the scheduled time, the post leaves the calendar and appears in the [hourglass](transactions.md) until the network confirms it.

## See also

- [The post editor](post-composer.md)
- [Account status and limits](limits.md)
- [Subscriptions](subscriptions.md)
