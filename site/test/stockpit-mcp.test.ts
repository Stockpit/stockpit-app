// MCP server: protocol handling with stub reads (no network). The reads themselves are covered by public-api.test.ts.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { ApiResult } from '../src/data/public-api-read.ts'
import { handleMcp, mcpInfoBody, TOOLS, wantsEventStream } from '../src/data/stockpit-mcp.ts'

const calls: string[] = []
const reads = {
  markets: async (): Promise<ApiResult> => (calls.push('markets'), { ok: true, body: { count: 1 } }),
  funding: async (s: string, h: number): Promise<ApiResult> => (calls.push(`funding ${s} ${h}`), { ok: true, body: { symbol: s } }),
  hyperliquidFunding: async (s: string, h: number): Promise<ApiResult> => (calls.push(`hyperliquid ${s} ${h}`), { ok: true, body: { symbol: s } }),
  compare: async (): Promise<ApiResult> => (calls.push('compare'), { ok: true, body: { count: 1 } }),
  account: async (i: number): Promise<ApiResult> => (calls.push(`account ${i}`), i === 2 ? { ok: false, status: 404, error: 'Lighter has no account #2' } : { ok: true, body: { account_index: i } }),
}

const send = (msg: unknown, headers: Record<string, string> = {}) => handleMcp(JSON.stringify(msg), new Headers(headers), reads)
const rpc = (method: string, params?: unknown, id: number | string = 1) => ({ jsonrpc: '2.0', id, method, ...(params ? { params } : {}) })
const result = (r: { body: unknown }) => (r.body as { result: Record<string, unknown> }).result
const error = (r: { body: unknown }) => (r.body as { error: { code: number; message: string } }).error

test('older clients: initialize answers their version, or 2025-11-25', async () => {
  const r = await send(rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } }))
  assert.equal(r.status, 200)
  assert.equal(result(r).protocolVersion, '2025-06-18')
  assert.deepEqual(result(r).capabilities, { tools: { listChanged: false } })
  assert.equal(result(await send(rpc('initialize', { protocolVersion: '2024-01-01' }))).protocolVersion, '2025-11-25')
  assert.deepEqual(await send({ jsonrpc: '2.0', method: 'notifications/initialized' }), { status: 202, body: null })
})

test('tools are read only and none can move money', async () => {
  const tools = result(await send(rpc('tools/list'))).tools as typeof TOOLS
  assert.deepEqual(tools.map((t) => t.name), ['list_stock_markets', 'get_funding_history', 'compare_funding', 'get_account'])
  for (const t of tools) assert.equal(t.annotations.readOnlyHint, true)
  assert.ok(!tools.some((t) => /order|trade|withdraw|transfer|deposit|sign/i.test(t.name)))
})

test('tools/call returns the read as structuredContent and text', async () => {
  calls.length = 0
  const m = result(await send(rpc('tools/call', { name: 'list_stock_markets', arguments: {} })))
  assert.deepEqual(m.structuredContent, { count: 1 })
  assert.deepEqual(m.content, [{ type: 'text', text: '{"count":1}' }])
  assert.equal(m.isError, false)
  await send(rpc('tools/call', { name: 'get_funding_history', arguments: { symbol: 'nvda' } }))
  await send(rpc('tools/call', { name: 'get_funding_history', arguments: { symbol: 'TSLA', hours: 24 } }))
  await send(rpc('tools/call', { name: 'get_account', arguments: { account_index: 56922 } }))
  assert.deepEqual(calls, ['markets', 'funding NVDA 168', 'funding TSLA 24', 'account 56922'])
})

test('funding history stays on Lighter unless the caller asks for Hyperliquid', async () => {
  calls.length = 0
  const history = (args: object) => send(rpc('tools/call', { name: 'get_funding_history', arguments: { symbol: 'NVDA', hours: 24, ...args } }))
  await history({})
  await history({ venue: 'lighter' })
  await history({ venue: 'hyperliquid' })
  await send(rpc('tools/call', { name: 'compare_funding', arguments: {} }))
  assert.deepEqual(calls, ['funding NVDA 24', 'funding NVDA 24', 'hyperliquid NVDA 24', 'compare'])
  const bad = result(await history({ venue: 'atlas' }))
  assert.equal(bad.isError, true)
  assert.match((bad.content as { text: string }[])[0].text, /lighter, hyperliquid/)
  assert.equal(calls.length, 4, 'an unknown venue is never read')
})

test('bad arguments and Lighter misses are tool errors, unknown tools are protocol errors', async () => {
  calls.length = 0
  const bad = result(await send(rpc('tools/call', { name: 'get_funding_history', arguments: { symbol: 'NVDA', hours: 0 } })))
  assert.equal(bad.isError, true)
  assert.match((bad.content as { text: string }[])[0].text, /1 to 720/)
  assert.equal(result(await send(rpc('tools/call', { name: 'get_account', arguments: { account_index: '56922' } }))).isError, true)
  const missing = result(await send(rpc('tools/call', { name: 'get_account', arguments: { account_index: 2 } })))
  assert.deepEqual(missing.content, [{ type: 'text', text: 'Lighter has no account #2' }])
  assert.deepEqual(calls, ['account 2'], 'bad arguments never reach Lighter')
  assert.equal(error(await send(rpc('tools/call', { name: 'place_order', arguments: {} }))).code, -32602)
  assert.equal(error(await send(rpc('resources/list'))).code, -32601)
})

test('2026-07-28 clients: no initialize, version and mirrored headers checked', async () => {
  const meta = { 'io.modelcontextprotocol/protocolVersion': '2026-07-28' }
  const ok = await send(rpc('tools/call', { name: 'get_account', arguments: { account_index: 1 }, _meta: meta }), {
    'MCP-Protocol-Version': '2026-07-28',
    'Mcp-Method': 'tools/call',
    'Mcp-Name': 'get_account',
  })
  assert.equal(ok.status, 200)
  assert.deepEqual((result(ok)._meta as Record<string, { name: string }>)['io.modelcontextprotocol/serverInfo'].name, 'stockpit')
  const mismatch = await send(rpc('tools/call', { name: 'get_account', arguments: { account_index: 1 } }), { 'Mcp-Name': 'list_stock_markets' })
  assert.equal(mismatch.status, 400)
  assert.equal(error(mismatch).code, -32020)
  assert.equal((await send(rpc('tools/list'), { 'MCP-Protocol-Version': '2030-01-01' })).status, 400)
})

test('malformed bodies', async () => {
  assert.equal((await handleMcp('{', new Headers(), reads)).status, 400)
  assert.equal((await send([rpc('ping')])).status, 400, 'batches are not part of the current spec')
  assert.equal(result(await send(rpc('ping'))).hasOwnProperty('_meta'), true)
})

test('a plain GET describes the server; an event stream request does not get one', () => {
  const info = mcpInfoBody('https://stockpit.pro')
  assert.equal(info.read_only, true)
  assert.deepEqual(info.tools.map((t) => t.name), TOOLS.map((t) => t.name))
  assert.match(info.try_it, /^curl -s https:\/\/stockpit\.pro\/mcp /)
  assert.equal(wantsEventStream('text/event-stream'), true)
  assert.equal(wantsEventStream('application/json, text/event-stream'), true)
  assert.equal(wantsEventStream('text/html,application/xhtml+xml'), false)
  assert.equal(wantsEventStream(null), false)
})
