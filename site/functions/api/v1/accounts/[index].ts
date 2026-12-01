// Cloudflare Pages Function: GET /api/v1/accounts/<index>
// One Lighter account as anyone can read it: equity, free margin and open positions with entry, unrealized pnl,
// liquidation price and how far the mark price is from it.
import { apiError, apiJson, parseAccountIndex } from '../../../../src/data/public-api.ts'
import { readAccountResult } from '../../../../src/data/public-api-read.ts'

type Ctx = { params: { index?: string | string[] } }

export const onRequestGet = async ({ params }: Ctx): Promise<Response> => {
  const index = parseAccountIndex(typeof params.index === 'string' ? params.index : undefined)
  if (index === null) return apiError(400, 'bad account index: a whole number')
  const r = await readAccountResult(index)
  return r.ok ? apiJson(200, r.body) : apiError(r.status, r.error)
}
