import { FUNDING_HOURS_DEFAULT, FUNDING_HOURS_MAX, parseAccountIndex, parseHours, parseSymbol } from '@/data/public-api'
import type { ApiResult } from '@/data/public-api-read'

// Stockpit's MCP server (Model Context Protocol, how AI apps call outside tools), served at /mcp by functions/mcp.ts.
// Read only: the same three Lighter reads as /api/v1, plus funding on Hyperliquid. There is no tool that signs, trades, deposits or withdraws, so an
// AI app connected here can look but never move money.
//
// Transport: Streamable HTTP, one JSON-RPC message per POST, answered with one JSON reply (no event stream, no
// sessions). Two kinds of client are served:
// - 2026-07-28 clients send no `initialize`; each request names its version in the MCP-Protocol-Version header or
//   params._meta, and Mcp-Method / Mcp-Name headers must match the body.
// - Older clients (2025-03-26 to 2025-11-25) start with `initialize`; nothing is remembered between requests.

export const SUPPORTED_VERSIONS = ['2026-07-28', '2025-11-25', '2025-06-18', '2025-03-26'] as const
const LATEST_WITH_INITIALIZE = '2025-11-25'

export const SERVER_INFO = { name: 'stockpit', title: 'Stockpit', version: '0.2.0' }

const INSTRUCTIONS =
  'Read-only data from Lighter Robinhood (stock perps, USDG margin), read live on each call, with funding on Hyperliquid ' +
  'for the stocks listed on both. Funding is in percent: positive means longs pay shorts. Values a venue did not give are null. These tools cannot trade or move money.'

export type McpReads = {
  markets: () => Promise<ApiResult>
  funding: (symbol: string, hours: number) => Promise<ApiResult>
  hyperliquidFunding: (symbol: string, hours: number) => Promise<ApiResult>
  compare: () => Promise<ApiResult>
  account: (index: number) => Promise<ApiResult>
}

const READ_ONLY = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true }

const VENUES = ['lighter', 'hyperliquid'] as const

export const TOOLS = [
  {
    name: 'list_stock_markets',
    title: 'List stock perps',
    description:
      'Every stock and ETF perp on Lighter Robinhood, sorted by 24h volume: symbol, market_id, price, change_24h_pct, ' +
      'volume_24h_usd, open_interest_usd, funding_apr_pct (yearly funding at the current hourly rate, positive when longs pay shorts).',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: READ_ONLY,
  },
  {
    name: 'get_funding_history',
    title: 'Funding history for one stock perp',
    description:
      'The funding Lighter or Hyperliquid charged each hour for one stock perp, oldest first, as percent per hour ' +
      '(positive: longs paid shorts), with the yearly average, low, high and how many hours longs paid.',
    inputSchema: {
      type: 'object',
      properties: {
        symbol: { type: 'string', description: 'Ticker, for example NVDA or SPY.' },
        hours: { type: 'integer', minimum: 1, maximum: FUNDING_HOURS_MAX, default: FUNDING_HOURS_DEFAULT, description: 'How many past hours.' },
        venue: { type: 'string', enum: VENUES, default: 'lighter', description: 'Whose funding to read. Not every stock is on Hyperliquid.' },
      },
      required: ['symbol'],
      additionalProperties: false,
    },
    annotations: READ_ONLY,
  },
  {
    name: 'compare_funding',
    title: 'Compare funding on Lighter and Hyperliquid',
    description:
      'Current yearly funding and price side by side for every stock perp on both Lighter Robinhood and Hyperliquid (its ' +
      'xyz stock markets), with the difference (Hyperliquid minus Lighter), and the list of stocks only Lighter has.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: READ_ONLY,
  },
  {
    name: 'get_account',
    title: 'Read a Lighter account',
    description:
      'One Lighter Robinhood account as anyone can read it: equity, free margin and open positions with entry price, ' +
      'unrealized pnl, liquidation price and how far the mark price is from it.',
    inputSchema: {
      type: 'object',
      properties: { account_index: { type: 'integer', minimum: 0, description: 'Lighter account number, for example 56922.' } },
      required: ['account_index'],
      additionalProperties: false,
    },
    annotations: READ_ONLY,
  },
]

export type McpReply = { status: number; body: unknown }

const CODE = { parse: -32700, invalidRequest: -32600, noMethod: -32601, invalidParams: -32602, headerMismatch: -32020 } as const

type Id = string | number | null
const rpcError = (status: number, id: Id, code: number, message: string, data?: unknown): McpReply => ({
  status,
  body: { jsonrpc: '2.0', id, error: { code, message, ...(data === undefined ? {} : { data }) } },
})
const rpcResult = (id: Id, result: Record<string, unknown>): McpReply => ({
  status: 200,
  body: { jsonrpc: '2.0', id, result: { ...result, _meta: { 'io.modelcontextprotocol/serverInfo': SERVER_INFO } } },
})

/** A tool's answer: the JSON as structuredContent and as text (for clients that only read text). */
function toolResult(r: ApiResult) {
  if (r.ok) return { content: [{ type: 'text', text: JSON.stringify(r.body) }], structuredContent: r.body, isError: false }
  return { content: [{ type: 'text', text: r.error }], isError: true }
}

const badArgs = (message: string) => toolResult({ ok: false, status: 400, error: message })

async function callTool(name: string, args: Record<string, unknown>, reads: McpReads) {
  if (name === 'list_stock_markets') return toolResult(await reads.markets())
  if (name === 'get_funding_history') {
    const symbol = parseSymbol(typeof args.symbol === 'string' ? args.symbol : undefined)
    if (!symbol) return badArgs('symbol must be a ticker like NVDA')
    const hours = args.hours === undefined ? FUNDING_HOURS_DEFAULT : parseHours(typeof args.hours === 'number' ? String(args.hours) : 'x')
    if (hours === null) return badArgs(`hours must be a whole number from 1 to ${FUNDING_HOURS_MAX}`)
    const venue = args.venue ?? 'lighter'
    if (venue === 'lighter') return toolResult(await reads.funding(symbol, hours))
    if (venue === 'hyperliquid') return toolResult(await reads.hyperliquidFunding(symbol, hours))
    return badArgs(`venue must be one of ${VENUES.join(', ')}`)
  }
  if (name === 'compare_funding') return toolResult(await reads.compare())
  if (name === 'get_account') {
    const index = parseAccountIndex(typeof args.account_index === 'number' ? String(args.account_index) : undefined)
    if (index === null) return badArgs('account_index must be a whole number')
    return toolResult(await reads.account(index))
  }
  return null
}

type Message = { jsonrpc?: unknown; id?: unknown; method?: unknown; params?: unknown }

/** One POST to /mcp: the raw body text and the request headers in, the HTTP status and JSON reply out. */
export async function handleMcp(text: string, headers: Headers, reads: McpReads): Promise<McpReply> {
  let msg: Message
  try {
    msg = JSON.parse(text) as Message
  } catch {
    return rpcError(400, null, CODE.parse, 'body is not JSON')
  }
  if (Array.isArray(msg) || !msg || typeof msg !== 'object' || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string')
    return rpcError(400, null, CODE.invalidRequest, 'send one JSON-RPC 2.0 message per request')

  const isRequest = typeof msg.id === 'string' || typeof msg.id === 'number'
  // Notifications (initialized, cancelled) and replies need no answer.
  if (!isRequest) return { status: 202, body: null }
  const id = msg.id as string | number
  const method = msg.method
  const params = (msg.params && typeof msg.params === 'object' ? msg.params : {}) as Record<string, unknown>

  const meta = (params._meta ?? {}) as Record<string, unknown>
  const version = headers.get('mcp-protocol-version') ?? (meta['io.modelcontextprotocol/protocolVersion'] as string | undefined)
  if (version && method !== 'initialize' && !(SUPPORTED_VERSIONS as readonly string[]).includes(version))
    return rpcError(400, id, CODE.invalidRequest, `Unsupported protocol version ${version}`, { supported: SUPPORTED_VERSIONS })

  const headerMethod = headers.get('mcp-method')
  if (headerMethod !== null && headerMethod !== method) return rpcError(400, id, CODE.headerMismatch, 'Mcp-Method header does not match the body')
  const headerName = headers.get('mcp-name')
  if (headerName !== null && method === 'tools/call' && headerName !== params.name)
    return rpcError(400, id, CODE.headerMismatch, 'Mcp-Name header does not match the tool name')

  if (method === 'initialize') {
    const asked = params.protocolVersion
    const protocolVersion = typeof asked === 'string' && (SUPPORTED_VERSIONS as readonly string[]).includes(asked) && asked !== '2026-07-28' ? asked : LATEST_WITH_INITIALIZE
    return rpcResult(id, { protocolVersion, capabilities: { tools: { listChanged: false } }, serverInfo: SERVER_INFO, instructions: INSTRUCTIONS })
  }
  if (method === 'ping') return rpcResult(id, {})
  if (method === 'tools/list') return rpcResult(id, { tools: TOOLS })
  if (method === 'tools/call') {
    if (typeof params.name !== 'string') return rpcError(200, id, CODE.invalidParams, 'params.name is missing')
    const args = (params.arguments && typeof params.arguments === 'object' ? params.arguments : {}) as Record<string, unknown>
    const result = await callTool(params.name, args, reads)
    if (!result) return rpcError(200, id, CODE.invalidParams, `Unknown tool: ${params.name}`)
    return rpcResult(id, result)
  }
  return rpcError(200, id, CODE.noMethod, `Method not found: ${method}`)
}

/**
 * What a plain GET of /mcp answers: a person or a checker opening the address, not an MCP client (those POST, or GET
 * with Accept: text/event-stream for a stream this server does not offer, which still gets 405). Same tool list as
 * tools/list, plus how to call it.
 */
export function mcpInfoBody(origin: string) {
  return {
    server: SERVER_INFO,
    transport: 'Streamable HTTP: POST one JSON-RPC message, get one JSON reply. No event stream, no sessions, no key.',
    protocol_versions: SUPPORTED_VERSIONS,
    read_only: true,
    instructions: INSTRUCTIONS,
    tools: TOOLS.map(({ name, title, description, inputSchema }) => ({ name, title, description, inputSchema })),
    try_it: `curl -s ${origin}/mcp -H 'content-type: application/json' -H 'accept: application/json, text/event-stream' -H 'mcp-protocol-version: 2025-11-25' -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"list_stock_markets","arguments":{}}}'`,
  }
}

/** Only an MCP client asks for an event stream; this server has none, so that GET is refused (405) as the spec says. */
export const wantsEventStream = (accept: string | null) => (accept ?? '').toLowerCase().includes('text/event-stream')
