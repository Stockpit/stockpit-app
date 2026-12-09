import { readFundingHistory, summarizeFunding } from '@/data/lighter-fundings'
import { LIGHTER_API, readStockMarkets, type RawMarket } from '@/data/lighter-markets'
import { toTradingAccount, type RawTradingAccount } from '@/data/lighter-trading'
import {
  accountBody,
  accountReplyKind,
  findMarket,
  fundingBody,
  marketsBody,
  marksById,
  MARKETS_QUERY_DEFAULT,
  tradesBody,
  type MarketsQuery,
  type RawAccountTrade,
} from '@/data/public-api'

// The three public reads, shared by the REST API (functions/api/v1) and the MCP server (functions/mcp.ts), so both
// answer with the same numbers. Each returns the reply body or a failure with the HTTP status it maps to.

export type ApiResult = { ok: true; body: unknown } | { ok: false; status: 400 | 404 | 502; error: string }

const ok = (body: unknown): ApiResult => ({ ok: true, body })
const fail = (status: 400 | 404 | 502, error: string): ApiResult => ({ ok: false, status, error })
const lighterDown = (e: unknown) => fail(502, `Lighter did not answer: ${(e as Error).message}`)

export async function readMarketsResult(query: MarketsQuery = MARKETS_QUERY_DEFAULT): Promise<ApiResult> {
  try {
    const { markets, readAt } = await readStockMarkets()
    return ok(marketsBody(markets, readAt, query))
  } catch (e) {
    return lighterDown(e)
  }
}

export async function readFundingResult(symbol: string, hours: number): Promise<ApiResult> {
  try {
    const { markets } = await readStockMarkets()
    const market = findMarket(markets, symbol)
    if (!market) return fail(404, `no stock perp ${symbol} on Lighter Robinhood`)
    const history = await readFundingHistory(market.id, hours)
    return ok(fundingBody(market, hours, history, summarizeFunding(history), new Date()))
  } catch (e) {
    return lighterDown(e)
  }
}

// Raw reads here (not readTradingAccount) because an unknown account must become a 404 and only the raw reply tells
// that apart from Lighter failing.
async function lighter(path: string): Promise<{ status: number; body: unknown }> {
  const r = await fetch(LIGHTER_API + path)
  return { status: r.status, body: await r.json().catch(() => null) }
}

export async function readAccountResult(index: number): Promise<ApiResult> {
  try {
    const [acc, details] = await Promise.all([lighter(`/account?by=index&value=${index}`), lighter('/orderBookDetails')])
    const kind = accountReplyKind(acc.status, acc.body)
    if (kind === 'not_found') return fail(404, `Lighter has no account #${index}`)
    const rows = (details.body as { order_book_details?: RawMarket[] } | null)?.order_book_details
    if (kind === 'failed' || details.status !== 200 || !rows) return fail(502, 'Lighter did not answer')
    const raw = (acc.body as { accounts: RawTradingAccount[] }).accounts[0]
    return ok(accountBody(index, toTradingAccount(raw), marksById(rows), new Date()))
  } catch (e) {
    return lighterDown(e)
  }
}

export async function readAccountTradesResult(index: number, limit: number): Promise<ApiResult> {
  try {
    const r = await lighter(`/trades?account_index=${index}&market_type=perp&sort_by=timestamp&sort_dir=desc&limit=${limit}`)
    const list = (r.body as { trades?: RawAccountTrade[] } | null)?.trades
    if (r.status !== 200 || !Array.isArray(list)) return fail(502, 'Lighter did not answer')
    return ok(tradesBody(index, list, limit, new Date()))
  } catch (e) {
    return lighterDown(e)
  }
}
