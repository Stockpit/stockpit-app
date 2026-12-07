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
- The key carries no IP lock. In "Run on its own" orders leave through a relay whose address changes, and Lighter only
  accepts fixed addresses. Accepted risk: someone who broke into our server could make bad trades in the locked markets
  until the key expires. They could not withdraw or transfer. The user can stop the agent or take the key back at any time.

## What the server holds

Only in "Run on its own" mode. The key's seed is sealed with AES-256-GCM under a Worker secret, with the account and key
slot bound in as associated data, so a sealed seed cannot be moved to another row (`agent/src/seal.ts`). It is opened
only inside the Worker to sign an order, and no reply carries it: `toView()` in `agent/src/store.ts` leaves it out. All
database queries use bound parameters.

In "Ask first" mode (the default) the seed stays in the user's browser and every order waits for the user to press
Approve.

## Before an order is sent

- The rule is read from plain words without a model (`site/src/lib/rule-from-words.ts`). The user sees the filled
  fields and what was assumed before saving. Size, leverage and daily loss limits are checked when the order is built.
- Right before signing, the agent reads Lighter again and sends only if the fresh read gives the same order
  (`stillValid` in `site/src/lib/agent-rule.ts`). Otherwise nothing is sent.
- Nonces: every action starts from the next nonce Lighter reports for that key, then counts up for the transactions in
  that one action (`site/src/lib/agent-run.ts`). A crash or restart cannot leave a stale nonce behind, because the next
  action reads it again.

## When something fails

- Anything Lighter does not accept, or a send that gets no answer, stops the agent instead of retrying. A refusal such as
  "not enough margin" would repeat, and an unanswered send may have landed. The user checks the receipt and presses
  Start again (`tick` in `agent/src/index.ts`).
- If the agent cannot run (Lighter unreachable, or any other error), the linked Telegram chat hears about it after five
  minutes and again when it runs again (`agent/src/outage.ts`). Missed minutes are not replayed: each minute reads the
  market fresh, so an old signal never becomes a trade.
- An expired key stops the agent and tells the chat.

## Tests

`site/test/` and `agent/test/` run on saved real Lighter replies, on every push and pull request
(`.github/workflows/test.yml`). They cover the rule parser, limits, key lock checks, sealing, outage messages and the
public API.

Nothing here is investment advice. Perps can be liquidated and you can lose your margin.
