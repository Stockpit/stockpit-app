# Stockpit

[![test](https://github.com/Stockpit/stockpit-app/actions/workflows/test.yml/badge.svg)](https://github.com/Stockpit/stockpit-app/actions/workflows/test.yml)

An AI agent that trades stock perps on Lighter Robinhood from rules you set. Live at https://stockpit.pro.

Two modes:

- **Ask first** (default): the agent proposes each order with its reason, and your browser signs and sends it.
- **Run on its own**: the agent signs and sends orders inside the limits you set.

Its Lighter API key is locked to the markets you pick and to an expiry date, so Lighter itself refuses withdrawals and
transfers made with it (error `71003`). What the key can do, what the server holds and what happens when something fails:
[SECURITY.md](SECURITY.md).

## Status

This repo holds the website (`site/`) and the "Run on its own" server (`agent/`). Both read live data from Lighter
Robinhood mainnet (`api.rh.lighter.xyz`). Both are live: the site at https://stockpit.pro (Cloudflare Pages) and the
server behind `stockpit.pro/api/agent` (a Cloudflare Worker). Trades placed through Stockpit are counted on `/stats`.

Pages:

- `/markets`: every stock perp in one sortable table; for the picked market, 7 days of hourly candles and of the funding
  Lighter charged each hour.
- `/app`: connect a wallet, deposit USDG to Lighter, pick markets, create and lock an agent key, set limits, then run a
  funding carry rule. "Ask first" proposes while the page is open and sends nothing until you press Approve. "Run on
  its own" hands the key to the server.
- `/security`: what the key can and cannot do with Lighter's own error codes, our $2 mainnet proof, a live check of any
  account's keys, and where Lighter is not available.
- `/agent/<account>`: one Lighter account as anyone can read it: equity, free margin, positions and their distance to
  liquidation.
- `/stats`: what Stockpit earned (Lighter `partnerStats` for #56922) and live totals for the stock perps.
- `/api`: the read-only JSON API (`/api/v1/...`, `/openapi.json`, `/llms.txt`) with a live "Try it".

`agent/` is a Cloudflare Worker with D1 and a cron every minute. It keeps a key only after Lighter shows it registered
on that account and locked to markets and a date; the seed is sealed with AES-GCM. It runs the same rule code as the
browser, checks again before signing, and sends orders through a relay in Tokyo.
Anything Lighter does not accept stops the agent instead of retrying. It refuses the countries in Lighter's terms.

Every 15 minutes the agent server also writes one shared market note (`agent/src/market-note.ts`): code picks the facts
with their numbers, and an AI model on OffRouter (`gemma-4-31b`, in a GPU enclave) words them. A note whose numbers are
not all in the facts is replaced by one code writes. Each AI note links the receipt OffRouter's enclave signed for it
(`offrouter.org/proof`). The model only explains; the rule decides every trade.

Rules can be typed in plain words (English or Indonesian) and are read without a model by
`site/src/lib/rule-from-words.ts`; the user checks the filled fields before saving.

Fees: none. Orders carry Lighter partner attribution to account #56922 with a fee of 0 (`site/src/lib/integrator.ts`), so
Lighter counts trades made through Stockpit while the user's account stays on Lighter's free Standard tier. The new key
approves this once in the Key & start step while it is still unlocked, with no wallet signature. Our own account #56922
sends no attribution.

`/mcp` is a read-only MCP server with the same three reads as `/api/v1`. No tool can trade or move money.

Telegram: [@stockpitai_bot](https://t.me/stockpitai_bot) answers `/status`, `/receipts`, `/markets` and `/help`, and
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
