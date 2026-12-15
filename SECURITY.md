# Security

Stockpit trades on a user's Lighter Robinhood account with a Lighter API key. This file says what that key can do, what
our server holds, and what happens when something fails. The live version, with Lighter's own error codes and a check of
any account's keys, is at https://stockpit.pro/security.

## Reporting a problem

Send a direct message to [@stockpithq](https://x.com/stockpithq) on X. Please do not open a public issue for anything
that could move a user's money.

## The agent key

- The key is created in the user's browser (`site/src/sections/setup-key-step.tsx`, using Lighter's own signer from
  `site/public/signer/`). The user's wallet registers it on their Lighter account. Stockpit never sees the wallet's
  private key or seed phrase.
- Before it is used, the key is locked on Lighter to the markets the user picked and to an expiry date. Lighter then
  refuses withdrawals and transfers made with it (error `71003`) and refuses every action after the date (`71001`).
  The server takes a key only after Lighter itself shows that lock (`agent/src/lighter-key-check.ts`).
- The key carries no IP lock. Orders our server sends leave through a relay whose address changes, and Lighter only
  accepts fixed addresses. Accepted risk: someone who broke into our server could make bad trades in the locked markets
  until the key expires. They could not withdraw or transfer. The user can stop the agent or take the key back at any time.

## What the server holds

A sealed copy of the agent key, in both modes, so every browser the user's wallet signs in to shows the same agent. The
key's seed is sealed with AES-256-GCM under a Worker secret, with the account and key slot bound in as associated data,
so a sealed seed cannot be moved to another row (`agent/src/seal.ts`).

The Worker opens it for two things only:

- To sign for the agent: every order in "Autopilot", the closing order in "Ask first", and when the user presses
  Stop.
- At sign-in, to hand the key to a browser whose wallet has just signed a sign-in message and owns the account on
  Lighter (`signIn` in `agent/src/index.ts`). No other reply carries it: `toView()` in `agent/src/store.ts` leaves it out.

In "Ask first" mode (the default) the user's browser signs with its own copy of the key, and nothing opens until the
user presses Approve. Right before that order is sent the page hands the position to the server, which closes it at the
user's stop, take profit or close level with every page closed (`agent/src/ask-exits.ts`). The server never opens a
position in this mode, its closing orders are reduce-only, and it leaves positions opened outside Stockpit alone. If the
server does not answer, the page sends nothing. "Remove agent" deletes the server's copy. All database queries use bound parameters.

## Before an order is sent

- The rule is read from plain words without a model (`site/src/lib/rule-from-words.ts`). The user sees the filled
  fields and what was assumed before saving. Size, leverage and daily loss limits are checked when the order is built.
- Right before signing, the agent reads Lighter again and sends only if the fresh read gives the same order
  (`stillValid` in `site/src/lib/agent-rule.ts`). Otherwise nothing is sent.
- Nonces: every action starts from the next nonce Lighter reports for that key, then counts up for the transactions in
  that one action (`site/src/lib/agent-run.ts`). A crash or restart cannot leave a stale nonce behind, because the next
  action reads it again.

## When something fails

- A close Lighter does not accept, in either mode, is tried again every minute from a fresh read. Stopping would leave the
  position without a stop, and a reduce-only order can never open or flip one. The chat hears about it once
  (`agent/src/record-receipt.ts`).
- In "Autopilot", an open Lighter refuses stops the agent, because a refusal such as "not enough margin" would repeat. The
  user checks the receipt and presses Start again. An open that gets no answer may have filled, so the agent keeps
  running: it reads the account again every minute, runs the exits on what filled, and opens only when nothing is open
  (`agent/src/autopilot-tick.ts`).
- Stop works until nothing is open. The agent opens nothing new from the moment it is pressed, and if a read or an order
  fails, the server tries again every minute and the page and the chat say what is still open (`agent/src/stop-tick.ts`).
- If the agent cannot run (Lighter unreachable, or any other error), the linked Telegram chat hears about it after five
  minutes and again when it runs again (`agent/src/outage.ts`). Missed minutes are not replayed: each minute reads the
  market fresh, so an old signal never becomes a trade.
- An expired key stops the agent and tells the chat.

## Tests

`site/test/` and `agent/test/` run on saved real Lighter replies, on every push and pull request
(`.github/workflows/test.yml`). They cover the rule parser, limits, key lock checks, sealing, outage messages and the
public API.

Nothing here is investment advice. Perps can be liquidated and you can lose your margin.
