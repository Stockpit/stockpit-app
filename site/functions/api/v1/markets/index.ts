// Cloudflare Pages Function: GET /api/v1/markets?sort=volume|funding|change|open_interest&order=desc|asc&limit=N
// Every stock perp on Lighter Robinhood with price, 24h change, volume, open interest and yearly funding. Read live
// through the same reader the /markets page uses; the response is cached 30 s. Without a query: all, by 24h volume.
import { apiError, apiJson, parseMarketsQuery } from '../../../../src/data/public-api.ts'
import { readMarketsResult } from '../../../../src/data/public-api-read.ts'

export const onRequestGet = async ({ request }: { request: Request }): Promise<Response> => {
  const query = parseMarketsQuery(new URL(request.url).searchParams)
  if (typeof query === 'string') return apiError(400, query)
  const r = await readMarketsResult(query)
  return r.ok ? apiJson(200, r.body) : apiError(r.status, r.error)
}
