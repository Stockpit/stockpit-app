---
name: stockpit
description: Live data for stock perps (perpetual futures on US stocks and ETFs such as NVDA, TSLA, SPY) on Lighter Robinhood, with USDG margin, through the Stockpit API or its MCP server. Use when the user asks for a stock perp's price, 24h volume, open interest or funding rate, the funding a market charged each hour, which stock perps pay the most funding, or what a Lighter account holds (equity, positions, liquidation price).
metadata:
  homepage: https://stockpit.pro
  docs: https://stockpit.pro/docs
---

# Stockpit

Stockpit reads Lighter Robinhood (`api.rh.lighter.xyz`, mainnet) live on every call and answers in JSON. Each reply has
`read_at` (when Lighter was read) and `source`. A value Lighter did not give is `null`: never fill it in.

## Pick a way in

1. **MCP tools** (best when your client has them): `https://stockpit.pro/mcp`, streamable HTTP, no key.
2. **HTTP**: `GET https://stockpit.pro/api/v1/...` with any HTTP client. No key, no signup, cached 30 s.
3. **Machine-readable lists**: `/llms.txt` and `/openapi.json` on the same site.

## What to call

| Ask | HTTP | MCP tool |
|---|---|---|
| Every stock perp: price, 24h change, volume, open interest, yearly funding | `GET /api/v1/markets` | `list_stock_markets` |
| Funding each hour for one market, with yearly average, low, high | `GET /api/v1/markets/{SYMBOL}/funding?hours=24` (1 to 720, default 168) | `get_funding_history` (`symbol`, `hours`) |
| The same history for what Hyperliquid charged | MCP only | `get_funding_history` (`symbol`, `hours`, `venue: hyperliquid`) |
| Funding now on Lighter and Hyperliquid, side by side | MCP only | `compare_funding` |
| One Lighter account: equity, free margin, positions, liquidation distance | `GET /api/v1/accounts/{index}` | `get_account` (`account_index`) |

## Reading the numbers

- `funding_apr_pct` is yearly funding at the current hourly rate, in percent. **Positive: longs pay shorts**, so a short
  collects it. Negative: shorts pay longs.
- Funding history `pct` is percent per hour, positive when longs paid shorts.
- `liquidation_distance_pct` is how far the mark price is from the liquidation price, in percent.
- `difference_apr_pct` is Hyperliquid's yearly funding minus Lighter's. Stocks in `only_on_lighter` have no Hyperliquid
  market to compare with.
- Prices and sizes are Lighter's unless the field says `hyperliquid`. Margin on Lighter Robinhood is USDG.

## What this cannot do

- No tool trades, signs, deposits or withdraws. Reads only.
- To trade, send the user to `https://stockpit.pro/app`. There the user's own wallet sets up a Lighter key
  locked to chosen markets; Lighter refuses withdrawals and transfers from that key (error 71003).
- Perps can be liquidated and the user can lose their margin. Give readings, not advice, and never promise profit.
- Stockpit charges no fee, on trades made through the app or on these reads.
