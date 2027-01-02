---
keywords: [bug, error, support, feedback, write to the developers, app details, logs]
---

# Reporting a bug

How to tell the developers about a problem and what to include so it can be found quickly.

## Where the button is

**“Report a bug”** is the last section of the left panel (on a phone, in the menu behind the three lines) and an item of the account menu behind your avatar in the header. The button opens a [chat](messenger.md) with the Bastyon NextGen support account. Describe the problem there, like a regular message; you can attach a screenshot. The conversation is encrypted, like any private chat.

If you report often, put the bug icon in the header: Settings → [“Header and panels”](settings.md#header-and-panels).

The report is sent from your account, so when you are not signed in the button asks you to sign in first and opens the chat afterwards. The messenger has to be on.

## Support diagnostics

Select **"Send anonymous diagnostic information"** below the last message in the private support chat. You can review the full file before sending it. Support can see your profile in the chat as with any other message.

The report includes the app version, system family, browser capabilities, interface settings, node connectivity, Tor and chat sync status. Errors and freezes are summarized using categories, counts and time ranges. The file excludes account identifiers, keys, passwords, messages, contacts, IP addresses, bridge addresses, phone model and raw logs.

For connection problems, optionally select **"Check connection"**. The app checks blockchain and chat service availability and updates the preview. Direct connections expose your IP address to those servers. This check does not send the report.

Review the file and select **"Send"** to share one encrypted attachment named `bastyon-report-v2.json`. Select **"Cancel"** to close the preview without sending it.

## What to write

- what you did, step by step;
- what you expected to see and what actually happened, with the exact error text;
- the app details — with the button in the chat with support; without the chat, the app version and where it is installed — they are at the top of **“Settings”** → **“What's new”**;
- a screenshot, if the error is visible.

The more precise the steps, the faster the bug is found and fixed.

> [!CAUTION]
> Never send your recovery phrase or private key to anyone — not to support, not to the developers. They are not needed to look into a bug, and whoever gets them takes over the account and the coins.

## Without an account or without the chat

If you cannot sign in or the chat is turned off, describe the problem on GitHub, in the Issues section of the app’s repository: [github.com/Vakutaghin/bastyon-nextgen/issues](https://github.com/Vakutaghin/bastyon-nextgen/issues). This needs a GitHub account. Everything you write there is public.

## See also

- [Troubleshooting](troubleshooting.md)
- [Settings](settings.md)
