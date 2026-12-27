// @stockpitai_bot: commands, link codes and every text it sends, without Telegram or Lighter.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { StockMarket } from '../../site/src/data/lighter-markets.ts'
import type { TradingAccount } from '../../site/src/data/lighter-trading.ts'
import type { Receipt, ServerAgent } from '../../site/src/lib/agent-run.ts'
import { BOT_COMMANDS, HELP, isLinkCode, linkUrl, marketsText, newLinkCode, parseCommand, pushStopped, receiptsText, RESUMED, statusText, STOPPED, UNKNOWN } from '../src/telegram.ts'

test('commands, with the bot name groups append and a link code on /start', () => {
  const code = newLinkCode()
  assert.ok(isLinkCode(code), code)
  assert.notEqual(newLinkCode(), code, 'random each time')
  assert.deepEqual(parseCommand(`/start ${code}`), { cmd: 'start', code })
  assert.deepEqual(parseCommand('/start'), { cmd: 'start' })
  assert.deepEqual(parseCommand('/start not-a-code'), { cmd: 'start' }, 'a bad code is ignored, not looked up')
  assert.deepEqual(parseCommand('/status@stockpitai_bot'), { cmd: 'status' })
  assert.deepEqual(parseCommand('  /RECEIPTS '), { cmd: 'receipts' })
  assert.deepEqual(parseCommand('/markets'), { cmd: 'markets' })
  assert.deepEqual(parseCommand('buy NVDA'), { cmd: 'unknown' })
  assert.equal(linkUrl(code), `https://t.me/stockpitai_bot?start=${code}`)
})

test('help says what the bot cannot do', () => {
  assert.match(HELP, /cannot trade, stop or change your agent/)
  assert.match(HELP, /Only you can withdraw or transfer/)
  assert.ok(!/—/.test(HELP))
})

const agent: ServerAgent = {
  account: 56922,
  slot: 5,
  markets: [15],
  validUntil: 1796700000,
  rule: { market: 15, enterAprPct: 15, exitAprPct: 0, sizeUsd: 10, leverage: 10, stopLossPct: 5, only: 'short' },
  limits: { maxPositionUsd: 50, dailyLossPct: 10 },
  status: 'running',
  mode: 'server',
  note: 'Funding is 3.5% a year. Waiting for +15.0% to open a short.',
  updatedAt: 0,
}
const at = new Date('2026-12-01T13:00:00Z')
const flat: TradingAccount = { wallet: '0x857e', equity: 2, available: 2, positions: new Map() } as unknown as TradingAccount

test('status: rule, key lock, last check and the live account', () => {
  assert.equal(
    statusText(agent, [{ id: 15, symbol: 'NVDA' }], flat, at),
    [
      'Agent for Lighter account #56922: running on Autopilot.',
      'Rule: Watch NVDA. Open a $10 short at 10x when Lighter pays shorts, once that pay reaches 15.0% a year. One position at a time. Close it when the pay falls under 0.0% a year, or when it is down 5.0% from entry.',
      'Key #5 trades only its locked markets until 2026-12-08.',
      'Last check: Funding is 3.5% a year. Waiting for +15.0% to open a short.',
      'Now: no position, equity $2.00 (Lighter, 2026-12-01 13:00 UTC).',
    ].join('\n'),
  )
  assert.match(statusText({ ...agent, mode: 'ask' }, [{ id: 15, symbol: 'NVDA' }], flat, at), /#56922: running, Ask first\./)
  assert.match(statusText({ ...agent, note: null, status: 'stopped' }, [{ id: 15, symbol: 'NVDA' }], null, at), /stopped\.[\s\S]*no data yet[\s\S]*Lighter did not answer/)
})

test('receipts show what Lighter accepted and refused', () => {
  const r: Receipt = {
    at: at.getTime(),
    action: 'Open short 0.0063 NVDA',
    reason: 'Funding is 16.0% a year.',
    sent: [
      { what: 'Leverage 10x on NVDA', code: 200 },
      { what: 'Sell 0.0063 NVDA', code: 21739, message: 'not enough margin' },
    ],
  }
  assert.equal(
    receiptsText([r]),
    'Open short 0.0063 NVDA (2026-12-01 13:00 UTC)\nFunding is 16.0% a year.\naccepted: Leverage 10x on NVDA\nrefused 21739: Sell 0.0063 NVDA (not enough margin)',
  )
  assert.match(receiptsText([]), /No receipts yet/)
  assert.equal(pushStopped('The key expired.'), 'Your agent stopped.\nThe key expired.')
})

test('markets: top five by size of funding either way, no data kept out', () => {
  const m = (symbol: string, fundingAprPct: number | null) => ({ id: 0, symbol, price: 1, changePct: 0, volumeUsd: 0, openInterestUsd: 0, fundingAprPct }) as StockMarket
  const text = marketsText([m('A', 1), m('B', -40), m('C', 30), m('D', null), m('E', 2), m('F', 3), m('G', 0.5)], at)
  assert.deepEqual(text.split('\n').slice(1, 6), [
    'B: -40.0% a year, shorts pay longs',
    'C: +30.0% a year, longs pay shorts',
    'F: +3.0% a year, longs pay shorts',
    'E: +2.0% a year, longs pay shorts',
    'A: +1.0% a year, longs pay shorts',
  ])
  assert.match(text, /A reading, not advice\.$/)
  assert.equal(marketsText([m('D', null)], at), 'No funding from Lighter yet.')
})

test('/stop and /resume only switch the chat\'s messages, and say the agent keeps running', () => {
  assert.deepEqual(parseCommand('/stop'), { cmd: 'stop' })
  assert.deepEqual(parseCommand('/STOP@stockpitai_bot'), { cmd: 'stop' })
  assert.deepEqual(parseCommand('/resume'), { cmd: 'resume' })
  assert.ok(HELP.includes('/stop') && HELP.includes('/resume'))
  assert.match(STOPPED, /not stopped/)
  assert.match(STOPPED, /\/resume/)
  assert.match(RESUMED, /on again/)
  for (const t of [STOPPED, RESUMED]) assert.ok(!t.includes('\u2014'), 'no em dash')
})

test('the Telegram menu lists every command the bot knows, in a shape Telegram accepts', () => {
  assert.equal(BOT_COMMANDS.length, 11)
  for (const { command, description } of BOT_COMMANDS) {
    assert.equal(parseCommand(`/${command}`).cmd, command, `/${command} parses to itself`)
    assert.match(command, /^[a-z0-9_]{1,32}$/)
    assert.ok(description.length >= 1 && description.length <= 256)
    assert.ok(!description.includes('\u2014'), 'no em dash')
    if (command !== 'start') {
      assert.ok(HELP.includes(`/${command}`), `/help mentions /${command}`)
      assert.ok(UNKNOWN.includes(`/${command}`), `the unknown reply mentions /${command}`)
    }
  }
  assert.equal(UNKNOWN, 'I only know /status, /receipts, /markets, /alert, /alerts, /unalert, /summary, /stop, /resume and /help.')
})
