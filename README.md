# Stockpit

An AI agent that trades stock perps on Lighter Robinhood from rules you set.

Two modes:

- **Ask first** (default): the agent proposes each order with its reason, and your browser signs and sends it.
- **Run on its own**: the agent signs and sends orders inside the limits you set.

Its Lighter API key is locked to the markets you pick and to an expiry date, so Lighter itself refuses withdrawals and
transfers made with it (error `71003`).

## Status

This repo holds the website. It reads live market data from Lighter Robinhood mainnet (`api.rh.lighter.xyz`).

`/app` sets up the agent: connect a wallet, deposit USDG to Lighter, pick markets, create and lock an agent key, set
limits. Then "Ask first" runs in the browser while the page is open: it reads Lighter every minute, turns a funding
carry rule into one proposal, and sends nothing until you press Approve. Before signing it reads and checks again.
Stop cancels open orders and closes positions with reduce-only orders. Receipts stay in the browser.

Not built yet: proposals while the page is closed, rules written in plain words, "Run on its own". Stockpit has not
placed a trade for anyone.

## Run the site

```bash
cd site
npm install
npm run dev     # http://localhost:4350
npm test        # market reader, setup, and the agent's rule, run on saved real Lighter replies
npm run build
```

`site/functions/lighter/candles.ts` is a Cloudflare Pages Function that relays Lighter `/candles` with a 60 second
shared cache. In dev, the Vite proxy in `site/vite.config.ts` does the same job.

Nothing here is investment advice. Perps can be liquidated and you can lose your margin.
