// Cloudflare Pages Function: GET /api/v1/markets
// Every stock perp on Lighter Robinhood with price, 24h change, volume, open interest and yearly funding. Read live
// through the same reader the /markets page uses; the response is cached 30 s.
import { apiError, apiJson } from '../../../../src/data/public-api.ts'
import { readMarketsResult } from '../../../../src/data/public-api-read.ts'

export const onRequestGet = async (): Promise<Response> => {
  const r = await readMarketsResult()
  return r.ok ? apiJson(200, r.body) : apiError(r.status, r.error)
}
