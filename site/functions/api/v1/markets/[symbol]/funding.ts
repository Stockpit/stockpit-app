// Cloudflare Pages Function: GET /api/v1/markets/<SYMBOL>/funding?hours=N   (N 1..720, default 168)
// The funding Lighter charged each hour for one stock perp (signed percent per hour, positive = longs paid) and the
// yearly average, low, high and hours longs paid over that window.
import { apiError, apiJson, parseHours, parseSymbol } from '../../../../../src/data/public-api.ts'
import { readFundingResult } from '../../../../../src/data/public-api-read.ts'

type Ctx = { request: Request; params: { symbol?: string | string[] } }

export const onRequestGet = async ({ request, params }: Ctx): Promise<Response> => {
  const symbol = parseSymbol(typeof params.symbol === 'string' ? params.symbol : undefined)
  if (!symbol) return apiError(400, 'bad symbol: use a ticker like NVDA')
  const hours = parseHours(new URL(request.url).searchParams.get('hours'))
  if (hours === null) return apiError(400, 'bad hours: a whole number from 1 to 720')
  const r = await readFundingResult(symbol, hours)
  return r.ok ? apiJson(200, r.body) : apiError(r.status, r.error)
}
