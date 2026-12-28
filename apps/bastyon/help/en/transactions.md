---
keywords: [transaction, confirmation, hourglass, pending, rejected, fee, block]
---

# Confirming actions

Why a post, a comment or a rating does not appear right away, what the hourglass in the header means, and why the network may refuse an action.

## Every action is a transaction

A post, a comment, a rating, a subscription, a block, a report, a profile change and a transfer are all [transactions](glossary.md#transaction). The app signs them with your account's key and sends them to a node. The node checks the transaction against the network rules and passes it on to the others, and within a minute or two it lands in a [block](glossary.md#block) — the network produces a new block about once a minute.

Until the transaction is in a block, other people do not see it yet: the post does not appear in their feeds, and the rating is not added to the score.

## The hourglass in the header

While at least one of your actions waits for a block, there is an hourglass icon in the header — on a computer and on a phone. It opens the **“Awaiting confirmation”** list. Each item shows the kind of action and the mark **“Not on-chain yet”**. When there is nothing to wait for, the hourglass disappears.

The calendar in the header counts [scheduled posts](post-settings.md) separately. At the scheduled time, the post moves to the hourglass if the network has yet to confirm it.

The hourglass tracks the following actions.

- posts, comments and post ratings;
- post promotion, PKOIN transfers, donations and mini app payments — with the amount;
- edits and deletions of posts and comments, comment ratings;
- profile and registration, subscriptions and unsubscriptions, blocks, complaints.

An action with a post has **“Open post”**, with a person — **“Profile”**, and any action has **“In the explorer”**: the transaction in the [blockchain explorer](explorer.md).

- **A post** is visible to you at once in your profile feed, marked **“Not yet published to the blockchain”**. It cannot be rated or commented on yet. The **“Open post”** button in the list shows how it will look.
- **A comment** appears under the post marked **“Pending”**.
- **A rating** shows up as stars under the post straight away.

When the network confirms an action, it leaves the list by itself, whatever page you are on. The app asks the node about every waiting action every 20 seconds, on every new block, after the connection comes back and when you return to the app; opening the hourglass asks once more. The post in your profile loses its mark and you get **“Post published on the blockchain”**. Waiting survives an app restart.

The app waits 10 minutes for ratings and an hour for everything else, and for a scheduled post an hour after its time; until then it is marked “Will be published” with the date. A post that never made it into a block stays in your profile marked **“Did not make it into the blockchain”**, and you get **“The post did not make it into the blockchain. It is kept in your profile”**. The text is still there: copy it and publish again, then remove the card with **“Remove”**. A comment gets the **“Error”** mark in that case. If a transfer left the hourglass, check it in the [wallet history](wallet-history.md).

## If the network refused

A node checks every action against the network rules and may reject it. The app then shows the reason right away, for example:

- the daily limit of posts, ratings or comments is used up;
- too many actions in a row;
- you have already rated this post;
- you have blocked the author or they have blocked you;
- the text is too long.

What each reason means and what to do about it is covered in [The network rejected an action](action-rejected.md).

## If the node did not answer in time

If the connection dropped or the node did not answer, the app does not know whether the transaction got through. It may have reached the network. Before you retry — especially a transfer — wait a couple of minutes and check the history in your [wallet](wallet-history.md) or in the [blockchain explorer](explorer.md). Otherwise the action may happen twice.

## Fees and balance

Social actions are almost free: the fee for a post, a comment or a rating is 0.00000001 PKOIN. But any transaction needs coins on the address: it spends them and immediately returns the change to your own address. New accounts get their first coins from the network when they sign up.

- **“No funds available for the transaction”** — there are no free coins on the address. Top up your [wallet](wallet.md).
- **“Wait until the network confirms your previous transaction, then try again.”** — the coins from your last action are still on their way. Wait a minute and try again.

A PKOIN transfer — from the wallet, in a chat, a tip, a paid subscription or mini-app payment — costs more: its fee depends on the size of the transaction and is usually 0.00001 PKOIN. When sending from the wallet you can choose who pays it — see [Transfers and fees](send-pkoin.md#the-fee).

## See also

- [The network rejected an action](action-rejected.md)
- [Account status and limits](limits.md)
- [Blockchain explorer](explorer.md)
