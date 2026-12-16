// Cloudflare Pages Function: POST /mcp, Stockpit's read-only MCP server (see src/data/stockpit-mcp.ts).
import {
  readAccountResult,
  readCompareResult,
  readFundingResult,
  readHyperliquidFundingResult,
  readMarketsResult,
} from '../src/data/public-api-read.ts'
import { handleMcp, mcpInfoBody, wantsEventStream } from '../src/data/stockpit-mcp.ts'

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
  'access-control-allow-headers': 'content-type, accept, mcp-protocol-version, mcp-method, mcp-name, mcp-session-id',
}

const reads = {
  markets: readMarketsResult,
  funding: readFundingResult,
  hyperliquidFunding: readHyperliquidFundingResult,
  compare: readCompareResult,
  account: readAccountResult,
}

export const onRequestOptions = async (): Promise<Response> => new Response(null, { status: 204, headers: CORS })

// No server-sent event stream: every answer comes back in the POST reply, so an MCP client's GET for a stream gets 405.
// Any other GET (someone opening the address) gets what the server is and how to call it.
export const onRequestGet = async ({ request }: { request: Request }): Promise<Response> => {
  const json = { ...CORS, 'content-type': 'application/json' }
  if (wantsEventStream(request.headers.get('accept')))
    return new Response(JSON.stringify({ error: 'POST JSON-RPC messages to /mcp' }), { status: 405, headers: { ...json, allow: 'GET, POST, OPTIONS' } })
  return new Response(JSON.stringify(mcpInfoBody(new URL(request.url).origin), null, 2), { status: 200, headers: { ...json, 'cache-control': 'public, max-age=300' } })
}

export const onRequestPost = async ({ request }: { request: Request }): Promise<Response> => {
  const reply = await handleMcp(await request.text(), request.headers, reads)
  const headers = { ...CORS, 'cache-control': 'no-store' }
  if (reply.body === null) return new Response(null, { status: reply.status, headers })
  return new Response(JSON.stringify(reply.body), { status: reply.status, headers: { ...headers, 'content-type': 'application/json' } })
}
