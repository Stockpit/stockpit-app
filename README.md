<p align="center">
  <img src=".github/banner.png" alt="Stockpit. Built on Lighter. AI on OffRouter. Your money and every order stay on Lighter; the AI runs sealed in an enclave." width="100%">
</p>

<p align="center">
  <a href="https://stockpit.pro"><b>Website</b></a> ·
  <a href="https://stockpit.pro/app">App</a> ·
  <a href="https://stockpit.pro/docs">Docs</a> ·
  <a href="https://stockpit.pro/security">Security</a> ·
  <a href="https://stockpit.pro/token">$STOCKPIT</a> ·
  <a href="CHANGELOG.md">Changelog</a> ·
  <a href="https://x.com/stockpithq">X</a>
</p>

<p align="center">
  <a href="https://github.com/Stockpit/stockpit-app/actions/workflows/test.yml"><img src="https://github.com/Stockpit/stockpit-app/actions/workflows/test.yml/badge.svg" alt="test"></a>
  <a href="https://lighter.xyz"><img src="https://img.shields.io/badge/trades%20on-Lighter%20Robinhood-0d0c0a" alt="trades on Lighter Robinhood"></a>
  <a href="https://offrouter.org/agents/0x3ca045a0b56e544a6a62610f210af323"><img src="https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Foffrouter.org%2Fv1%2Fstudio%2Fagents%2F0x3ca045a0b56e544a6a62610f210af323%2Fpublic&query=%24.status&label=AI%20on%20OffRouter&color=1f2b27" alt="AI on OffRouter, live status"></a>
  <a href="https://offrouter.org/agents/0x3ca045a0b56e544a6a62610f210af323"><img src="https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Foffrouter.org%2Fv1%2Fstudio%2Fagents%2F0x3ca045a0b56e544a6a62610f210af323%2Fpublic&query=%24.evaluation.score&label=private%20judge&suffix=%2F100&color=1f2b27" alt="private judge score, live"></a>
</p>

<p align="center">
  <a href="https://heyresearch.xyz/project/stockpit?utm_source=badge&utm_medium=readme"><img src="https://heyresearch.xyz/api/badge/stockpit" alt="Stockpit on HEY Research Lab" width="330" height="90"></a>
</p>

# Stockpit

Stockpit is an AI agent that trades stock perps on Lighter Robinhood from rules you write in plain words. It charges no
fee, and your money stays in your own Lighter account.

- **Ask first** (default): the agent proposes each order with its reason, and your browser signs and sends it. Our
  server closes it at your stop, take profit or close level, also with every page closed.
- **Autopilot** (formerly "Run on its own"): the agent signs and sends orders inside the limits you set: largest
  position, daily loss cap and a stop button, checked when an order is built and again before it is sent. It opens
  positions only for wallets holding 1,000,000 `$STOCKPIT`.
- **Rules in plain words:** `short when funding is over 15% a year, at most $50, stop at a 5% loss` is read by code,
  with no model, and you check every field before saving.
- **Market agent:** runs on OffRouter inside a hardware enclave, reads every stock perp every four hours, is scored by a
  private judge and receipts every model call. It only reads. Its runs and receipt ids as JSON:
  [OffRouter public read](https://offrouter.org/v1/studio/agents/0x3ca045a0b56e544a6a62610f210af323/public).

**Trades on Lighter, AI on OffRouter.** Your money, your orders and the key lock live on Lighter. The AI runs on
[OffRouter](https://offrouter.org), the private AI layer for Robinhood Chain. It never holds a key and never sends an
order. Step by step, with links to every run and its receipts: [stockpit.pro/docs](https://stockpit.pro/docs#docs-built).

**Only you can withdraw.** The agent trades with a separate Lighter API key that your wallet locks to the markets you
pick (up to 16) and to an expiry date. Lighter itself refuses any withdrawal or transfer from that key (error `71003`).
On 9 Dec 2026 a locked key tried to withdraw $1 on mainnet and Lighter refused it:
[the raw replies](https://stockpit.pro/proof/key-lock-2026-12-09.json). What the key can do, what the server holds and what happens when
something fails: [SECURITY.md](SECURITY.md).

## Accounts Stockpit controls

| Role | Where | Account |
| --- | --- | --- |
| Partner attribution and test account | Lighter Robinhood | [#56922](https://stockpit.pro/agent/56922): orders carry it with a fee of 0, so Lighter counts trades made through Stockpit. The team's own test trades through the app: [its trades](https://stockpit.pro/api/v1/accounts/56922/trades) |
| Market agent wallet | Robinhood Chain (chain id 4663), on OffRouter | [`0xda2599fe2A7c89a29D345b1DdB430DB8ef2e73da`](https://robinhoodchain.blockscout.com/address/0xda2599fe2A7c89a29D345b1DdB430DB8ef2e73da): pays the agent's own runs |

Stockpit never holds user funds.

## Token

`$STOCKPIT` on Robinhood Chain, launched on Pons: `0x8D059B48950DC9F9B7A21648cd390eCd023b7DE7`

Check it on [Blockscout](https://robinhoodchain.blockscout.com/token/0x8D059B48950DC9F9B7A21648cd390eCd023b7DE7),
[GeckoTerminal](https://www.geckoterminal.com/robinhood/tokens/0x8D059B48950DC9F9B7A21648cd390eCd023b7DE7) or [Pons](https://ponsfamily.com/launchpad/0x8D059B48950DC9F9B7A21648cd390eCd023b7DE7).
This is the only contract; the same address is on [stockpit.pro/token](https://stockpit.pro/token) and in @stockpithq's bio.

Autopilot opens positions only for wallets holding 1,000,000 `$STOCKPIT`. The tokens stay in the wallet: the server reads
the balance when Autopilot is turned on and once a day ([`agent/src/holder.ts`](agent/src/holder.ts)). Under that amount
it opens nothing new, and the exits keep running. The same amount gives one vote on what we build next, on
[stockpit.pro/token](https://stockpit.pro/token) ([`agent/src/vote.ts`](agent/src/vote.ts)); 5,000,000 adds a daily summary in
Telegram ([`agent/src/daily-summary.ts`](agent/src/daily-summary.ts)). Ask first, the rule test, the stop, the limits, Stop and withdrawing
need no token. What is live and what is planned, as data: [stockpit.pro/api/v1/holders](https://stockpit.pro/api/v1/holders).

## Where the key code is

| File | What it does |
| --- | --- |
| [`site/src/sections/setup-key-step.tsx`](site/src/sections/setup-key-step.tsx) | Creates the agent key in the browser with Lighter's signer and has your wallet lock it to markets and a date |
| [`agent/src/lighter-key-check.ts`](agent/src/lighter-key-check.ts) | The server takes a key only after Lighter shows it registered on that account and locked |
| [`agent/src/seal.ts`](agent/src/seal.ts) | Seals the key seed with AES-256-GCM, bound to its account and slot |
| [`site/src/lib/agent-rule.ts`](site/src/lib/agent-rule.ts) | The rule both modes run, in the browser and on the server |
| [`site/src/lib/integrator.ts`](site/src/lib/integrator.ts) | The fee-0 partner attribution to #56922 |
| [`site/src/lib/lighter-restricted.ts`](site/src/lib/lighter-restricted.ts) | The countries Lighter's terms exclude, refused by both modes |

## Check it yourself

- The agent trading on its own on mainnet, 3-4 Dec 2026: 6 orders with its reasons and Lighter tx hashes, each matched to
  Lighter's fill: [stockpit.pro/proof/agent-orders-56922-2026-12-03.json](https://stockpit.pro/proof/agent-orders-56922-2026-12-03.json).
- The agent key trying to withdraw $1 on mainnet and Lighter refusing it (71003), 9 Dec 2026:
  [stockpit.pro/proof/key-lock-2026-12-09.json](https://stockpit.pro/proof/key-lock-2026-12-09.json).
- Any account's keys, live from Lighter: [stockpit.pro/security](https://stockpit.pro/security).
- Any account as anyone can read it (equity, positions, distance to liquidation): `stockpit.pro/agent/<account>`.
- Real trades sent through Stockpit: the team's own account #56922, listed by Lighter itself
  ([Lighter's public API](https://api.rh.lighter.xyz/api/v1/trades?account_index=56922&market_type=perp&sort_by=timestamp&sort_dir=desc&limit=100)),
  or with side and role worked out: [stockpit.pro/api/v1/accounts/56922/trades](https://stockpit.pro/api/v1/accounts/56922/trades).
- The AI note's enclave receipt as JSON: `note.receipt` from [stockpit.pro/api/agent/market-note](https://stockpit.pro/api/agent/market-note),
  read at `offrouter.org/v1/private/receipts/<receipt>` ([example, 9 Dec 2026](https://offrouter.org/v1/private/receipts/rcpt-3c551b8aaeb6f61b14a327be)).
- The market agent's standing and runs as JSON: [OffRouter public read](https://offrouter.org/v1/studio/agents/0x3ca045a0b56e544a6a62610f210af323/public).
- The market agent's standing, runs and receipts, live from OffRouter: [stockpit.pro/docs](https://stockpit.pro/docs#docs-built),
  or OffRouter's own [agent page](https://offrouter.org/agents/0x3ca045a0b56e544a6a62610f210af323).

## Status

This repo holds the website (`site/`) and the Autopilot server (`agent/`). Both read live data from Lighter
Robinhood mainnet (`api.rh.lighter.xyz`). Both are live: the site at https://stockpit.pro (Cloudflare Pages) and the
server behind `stockpit.pro/api/agent` (a Cloudflare Worker). Trades placed through Stockpit are counted on `/stats`.

Pages:

- `/markets`: every stock perp in one sortable table; for the picked market, 7 days of hourly candles and of the funding
  Lighter charged each hour.
- `/app`: connect a wallet, deposit USDG to Lighter, pick markets, create and lock an agent key, set limits, then run a
  funding carry rule. "Ask first" proposes while the page is open and opens nothing until you press Approve; the server
  then runs the exits. Autopilot leaves every order to the server.
- `/security`: what the key can and cannot do with Lighter's own error codes, our $2 mainnet proof, a live check of any
  account's keys, and where Lighter is not available.
- `/agent/<account>`: one Lighter account as anyone can read it: equity, free margin, positions and their distance to
  liquidation.
- `/stats`: what Stockpit earned (Lighter `partnerStats` for #56922) and live totals for the stock perps.
- `/roadmap`: the plan, what shipped with its pull request, and GitHub's own count of merged changes.
- `/api`: the read-only JSON API (`/api/v1/...`, `/openapi.json`, `/llms.txt`) with a live "Try it".

`agent/` is a Cloudflare Worker with D1 and a cron every minute. It keeps a key only after Lighter shows it registered
on that account and locked to markets and a date; the seed is sealed with AES-GCM. It runs the same rule code as the
browser, checks again before signing, and sends orders through a relay in Tokyo.
A close Lighter does not accept is tried again every minute, and so is Stop until nothing is open. An open Lighter refuses
stops an agent on Autopilot instead of repeating. It refuses the countries in Lighter's terms.

Both modes refuse to open a position that Lighter would liquidate before its stop, worked out from the whole account's
balance (`missingAtStop` in [`agent-rule.ts`](site/src/lib/agent-rule.ts)). They say how much is missing, or use the next
market that fits.

Every 15 minutes the agent server also writes one shared market note (`agent/src/market-note.ts`): code picks the facts
with their numbers, and an AI model on OffRouter (`gemma-4-31b`, in a GPU enclave) words them. A note whose numbers are
not all in the facts is replaced by one code writes. Each AI note links the receipt OffRouter's enclave signed for it
(`offrouter.org/proof`). The model only explains; the rule decides every trade.

Rules can be typed in plain words and are read without a model by
`site/src/lib/rule-from-words.ts`; the user checks the filled fields before saving.

Fees: none. Orders carry Lighter partner attribution to account #56922 with a fee of 0 (`site/src/lib/integrator.ts`), so
Lighter counts trades made through Stockpit while the user's account stays on Lighter's free Standard tier. The new key
approves this once in the Key & start step while it is still unlocked, with no wallet signature. Our own account #56922
sends no attribution.

`/mcp` is a read-only MCP server with the same three reads as `/api/v1`, plus funding on Hyperliquid for the stocks
listed on both venues (`site/src/data/hyperliquid-funding.ts`). No tool can trade or move money.

Telegram: [@stockpitai_bot](https://t.me/stockpitai_bot) answers `/status`, `/receipts`, `/markets`, `/alert`, `/alerts`, `/unalert`, `/summary` and `/help`, and
messages a linked chat whenever the server sends orders or stops the agent. A chat is linked only through a one-time
link (15 minutes) made in step 6 by the key's owner. The bot reads and reports; it cannot trade, stop or change an
agent. Webhook at `/telegram` on the agent Worker, checked against `TELEGRAM_WEBHOOK_SECRET`.

Not built yet: "Ask first" proposals by Telegram while the page is closed.

## Run the site

```bash
cd site
npm install
npm run dev     # http://localhost:4350
npm test        # market reader, funding, setup, the agent's rule and the public API, on saved real Lighter replies
npm run build
```

`site/functions/lighter/candles.ts` is a Cloudflare Pages Function that relays Lighter `/candles` with a 60 second
shared cache. In dev, the Vite proxy in `site/vite.config.ts` does the same job.

## Run the agent server locally

```bash
cd agent
npm run types                                                       # Worker types, generated
npx wrangler@4.169.1 d1 migrations apply stockpit-agent --local
npm run dev                                                         # http://localhost:8797, the site proxies /api/agent to it
npm test
```

It needs `agent/.dev.vars` with `AGENT_SEAL_KEY` (32 random bytes, base64), `COURIER_SECRET` and `COURIER_URL`.
`OFFROUTER_KEY` (an OffRouter prepaid key) is optional: without it, code writes every market note and nothing is spent.

Both test suites, the site build and both typechecks run on every push and pull request (`.github/workflows/test.yml`).

Nothing here is investment advice. Perps can be liquidated and you can lose your margin.
