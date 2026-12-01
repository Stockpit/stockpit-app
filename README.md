# Stockpit

An AI agent that trades stock perps on Lighter Robinhood from rules you write in plain words.

Two modes:

- **Ask first** (default): the agent proposes each order with its reason, and your browser signs and sends it.
- **Run on its own**: the agent signs and sends orders inside the limits you set.

Its Lighter API key is locked to the markets you pick and to an expiry date, so Lighter itself refuses withdrawals and
transfers made with it (error `71003`).

## Status

This repo holds the website. It reads live market data from Lighter Robinhood mainnet (`api.rh.lighter.xyz`).
The agent app is not built yet, and Stockpit has not placed a trade for anyone.

## Run the site

```bash
cd site
npm install
npm run dev     # http://localhost:4350
npm test        # market filter and candle reader, run on saved real Lighter replies
npm run build
```

`site/functions/lighter/candles.ts` is a Cloudflare Pages Function that relays Lighter `/candles` with a 60 second
shared cache. In dev, the Vite proxy in `site/vite.config.ts` does the same job.

Nothing here is investment advice. Perps can be liquidated and you can lose your margin.
