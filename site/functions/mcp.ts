// Cloudflare Pages Function: POST /mcp, Stockpit's read-only MCP server (see src/data/stockpit-mcp.ts).
import { readAccountResult, readFundingResult, readMarketsResult } from '../src/data/public-api-read.ts'
import { handleMcp } from '../src/data/stockpit-mcp.ts'

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'POST, OPTIONS',
  'access-control-allow-headers': 'content-type, accept, mcp-protocol-version, mcp-method, mcp-name, mcp-session-id',
}

const reads = { markets: readMarketsResult, funding: readFundingResult, account: readAccountResult }

export const onRequestOptions = async (): Promise<Response> => new Response(null, { status: 204, headers: CORS })

// No server-sent event stream: every answer comes back in the POST reply.
export const onRequestGet = async (): Promise<Response> =>
  new Response(JSON.stringify({ error: 'POST JSON-RPC messages to /mcp' }), { status: 405, headers: { ...CORS, allow: 'POST, OPTIONS', 'content-type': 'application/json' } })

export const onRequestPost = async ({ request }: { request: Request }): Promise<Response> => {
  const reply = await handleMcp(await request.text(), request.headers, reads)
  const headers = { ...CORS, 'cache-control': 'no-store' }
  if (reply.body === null) return new Response(null, { status: reply.status, headers })
  return new Response(JSON.stringify(reply.body), { status: reply.status, headers: { ...headers, 'content-type': 'application/json' } })
}
