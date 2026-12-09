// Cloudflare Pages Function: GET /api/v1/accounts/<index>/trades?limit=25
// One Lighter account's latest perp trades, newest first, read from Lighter's public /trades. Each row carries Lighter's
// own transaction hash and block height, and the reply links the same read straight from Lighter.
import { apiError, apiJson, parseAccountIndex, TRADES_LIMIT_MAX } from '../../../../../src/data/public-api.ts'
import { readAccountTradesResult } from '../../../../../src/data/public-api-read.ts'

type Ctx = { params: { index?: string | string[] }; request: Request }

export const onRequestGet = async ({ params, request }: Ctx): Promise<Response> => {
  const index = parseAccountIndex(typeof params.index === 'string' ? params.index : undefined)
  if (index === null) return apiError(400, 'bad account index: a whole number')
  const raw = new URL(request.url).searchParams.get('limit')
  const limit = raw === null ? 25 : /^\d{1,3}$/.test(raw) ? Number(raw) : NaN
  if (!(limit >= 1 && limit <= TRADES_LIMIT_MAX)) return apiError(400, `bad limit: 1 to ${TRADES_LIMIT_MAX}`)
  const r = await readAccountTradesResult(index, limit)
  return r.ok ? apiJson(200, r.body) : apiError(r.status, r.error)
}
