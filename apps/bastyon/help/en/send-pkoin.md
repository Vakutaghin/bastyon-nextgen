---
keywords: [transfer, send PKOIN, fee, recipient, irreversible, transfer message]
---

# Transfers and fees

How to send PKOIN by name or address, who pays the fee and why a transfer cannot be undone.

## Sending

1. Open the [wallet](bastyon://wallets), the **“Transfers”** tab, **“Send”** mode.
2. **“Recipient (name or address)”**: start typing an account name and pick the person from the list — their login appears under the field. Or paste a whole address.
3. **“Amount (PKOIN)”**.
4. **“Message (optional)”** — for example, what the transfer is for. It holds 80 Latin letters or 40 Cyrillic ones: the network accepts up to 80 bytes, and a Cyrillic letter takes two. It is written to the blockchain: the recipient and anyone who opens this transaction will see it. Do not put anything private there.
5. **“Fee”** — who pays it, see below.
6. Select **"Review transfer"**. Check both addresses, the message, the recipient amount, the fee and the total debit. Select **"Confirm"** to send or **"Cancel"** to edit the transfer.

Once the transfer goes to the network, its number (TXID) and the fee charged appear under the form. The balance updates when the network confirms the transfer, usually within a minute.

You can send only from the main wallet. To send PKOIN right in a conversation, see [Sending PKOIN in a chat](pkoin-in-chat.md).

## The fee <!-- #fee -->

The fee for a transfer depends on the size of the transaction: 0.00002 PKOIN per kilobyte, but no less than 0.00001 PKOIN. An ordinary transfer costs exactly 0.00001 PKOIN. It comes out higher when the amount is gathered from many small incoming payments to the wallet: each of them makes the transaction bigger. A post, a rating and other actions on the network cost less — 0.00000001 PKOIN — but the network does not accept a transfer with such a fee.

In the **“Fee”** field choose who pays it:

- **"Recipient pays"** is the default. The fee comes out of the amount you enter.
- **"Sender pays"** adds the fee on top. The recipient gets the full amount you enter.

The recipient must get at least 0.000007 PKOIN. Change below that threshold is added to the network fee and included in the total shown before confirmation. If the available coins change while you review the payment, check the new calculation before sending.

## If a transfer does not go through

- **“This address belongs to another network. A Bastyon address starts with "P".”** — you pasted an address of another cryptocurrency.
- **“Invalid wallet address format”** — the address has a typo.
- **“Insufficient funds for transfer including the fee”** — the wallet has fewer coins than the amount plus the fee.

## A transfer is irreversible

A transfer cannot be cancelled, and the coins cannot be taken back by force: only the recipient can return them by sending them back. Check the address and the amount before you press the button.

If the app did not get an answer from the node in time, the transfer may still have gone through. Do not repeat it right away: wait a couple of minutes and look at the [transaction history](wallet-history.md) — see [Confirming actions](transactions.md).

If the response is lost, save the transaction ID (TXID) if available. During the current session the app asks you to confirm that you checked your history before sending again to the same address. Reloading clears the warning. Always check your history before trying again.

## See also

- [Transaction history](wallet-history.md)
- [Sending PKOIN in a chat](pkoin-in-chat.md)
- [Tipping the author](tips.md)
