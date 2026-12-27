import type { AgentMode, Guard, PublicAgent, Receipt, ServerAgent } from '@/lib/agent-run'

export type AgentRow = {
  account: number
  wallet: string
  slot: number
  pubkey: string
  seed_sealed: string
  markets: string
  valid_until: number
  rule: string
  limits: string
  status: 'running' | 'stopped'
  /** 1 after Stop, until a later minute finds nothing open in the key's markets. See migrations/0010_stopping.sql. */
  stopping: number
  /** Who opens positions: our server every minute ('server', Autopilot) or an open page ('ask', Ask first). */
  mode: AgentMode
  note: string | null
  day: string | null
  day_equity: number | null
  created_at: number
  updated_at: number
  /** Telegram chat linked through @stockpitai_bot, or null. */
  chat_id: string | null
  /** First failed tick in a row (unix ms), null while it runs; and whether the chat was told (0 or 1). */
  failing_since: number | null
  failing_told: number
  /** The last UTC day the wallet's $STOCKPIT balance was enough for Autopilot, null when it was not. See holder.ts. */
  holder_day: string | null
  /** The last New York day the daily summary was handled for this agent's chat, and 1 when the chat turned it off. */
  summary_day: string | null
  summary_off: number
}

/** What the site may see: everything except the sealed seed. `guards`: the positions our server closes in Ask first. */
export const toView = (r: AgentRow, guards: Guard[] = []): ServerAgent => ({
  account: r.account,
  slot: r.slot,
  markets: JSON.parse(r.markets),
  validUntil: r.valid_until,
  rule: JSON.parse(r.rule),
  limits: JSON.parse(r.limits),
  status: r.status,
  stopping: r.stopping === 1,
  mode: r.mode,
  note: r.note,
  updatedAt: r.updated_at,
  createdAt: r.created_at,
  telegramLinked: r.chat_id !== null,
  autopilotPaused: r.mode === 'server' && r.holder_day === null,
  guards,
})

/**
 * What anyone may see about an account's agent without signing (owner, 4 Dec 2026: a connected wallet should see its
 * agent at once). Only what Lighter already shows in public or what the page needs to draw it: status, markets, the
 * rule (for the stop line), dates. No limits, receipts, Telegram link, wallet or key.
 */
export const toPublicView = (r: AgentRow): PublicAgent => ({
  account: r.account,
  markets: JSON.parse(r.markets),
  validUntil: r.valid_until,
  rule: JSON.parse(r.rule),
  status: r.status,
  stopping: r.stopping === 1,
  mode: r.mode,
  note: r.note,
  updatedAt: r.updated_at,
  createdAt: r.created_at,
})

export const getAgent = (db: D1Database, account: number) => db.prepare('SELECT * FROM agents WHERE account = ?').bind(account).first<AgentRow>()

const HAS_GUARD = 'EXISTS (SELECT 1 FROM guards g WHERE g.account = agents.account)'

/**
 * The agents the cron runs: running, and either on Autopilot or in Ask first with a position to close; and stopped ones
 * whose positions Stop still has to close. An open page opens the positions of an Ask first agent.
 */
export const runningAgents = (db: D1Database) =>
  db.prepare(`SELECT * FROM agents WHERE stopping = 1 OR (status = 'running' AND (mode = 'server' OR ${HAS_GUARD}))`).all<AgentRow>().then((r) => r.results)

// Guards: the positions opened through Stockpit in Ask first, whose exits our server runs. See migrations/0009_guards.sql.

export const getGuards = (db: D1Database, account: number) =>
  db.prepare('SELECT market, side, by, at FROM guards WHERE account = ? ORDER BY at').bind(account).all<Guard>().then((r) => r.results)

const insertGuard = (db: D1Database, account: number, g: Guard) =>
  db
    .prepare('INSERT INTO guards (account, market, side, by, at) VALUES (?1, ?2, ?3, ?4, ?5) ON CONFLICT (account, market) DO UPDATE SET side = ?3, by = ?4, at = ?5')
    .bind(account, g.market, g.side, g.by, g.at)

export const putGuard = (db: D1Database, account: number, g: Guard) => insertGuard(db, account, g).run()

/** Drops guards whose position is gone. Matched on `at` too, so one approved again while the tick ran stays. */
export async function dropGuards(db: D1Database, account: number, gone: Guard[]) {
  if (!gone.length) return
  await db.batch(gone.map((g) => db.prepare('DELETE FROM guards WHERE account = ? AND market = ? AND at = ?').bind(account, g.market, g.at)))
}

/** Puts these in place of every guard the account has. */
export const replaceGuards = (db: D1Database, account: number, guards: Guard[]) =>
  db.batch([db.prepare('DELETE FROM guards WHERE account = ?').bind(account), ...guards.map((g) => insertGuard(db, account, g))])

export function putAgent(
  db: D1Database,
  a: Omit<AgentRow, 'note' | 'stopping' | 'day' | 'day_equity' | 'created_at' | 'updated_at' | 'chat_id' | 'failing_since' | 'failing_told' | 'holder_day' | 'summary_day' | 'summary_off'>,
  now: number,
) {
  return db
    .prepare(
      `INSERT INTO agents (account, wallet, slot, pubkey, seed_sealed, markets, valid_until, rule, limits, status, mode, created_at, updated_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?12, ?11, ?11)
       ON CONFLICT (account) DO UPDATE SET wallet = ?2, slot = ?3, pubkey = ?4, seed_sealed = ?5, markets = ?6,
         valid_until = ?7, rule = ?8, limits = ?9, status = ?10, stopping = 0, mode = ?12, note = NULL, failing_since = NULL, failing_told = 0, updated_at = ?11`,
    )
    .bind(a.account, a.wallet, a.slot, a.pubkey, a.seed_sealed, a.markets, a.valid_until, a.rule, a.limits, a.status, now, a.mode)
    .run()
}

/** Also ends a Stop that is still closing: it finished, the key expired, or the user started the agent again. */
export const setStatus = (db: D1Database, account: number, status: 'running' | 'stopped', note: string, now: number) =>
  db.prepare('UPDATE agents SET status = ?2, stopping = 0, note = ?3, updated_at = ?4 WHERE account = ?1').bind(account, status, note, now).run()

/** Stop was pressed: nothing new opens from here on, and the cron closes what is open until nothing is left. */
export const beginStop = (db: D1Database, account: number, now: number) =>
  db.prepare("UPDATE agents SET status = 'stopped', stopping = 1, updated_at = ?2 WHERE account = ?1").bind(account, now).run()

/** Writes the note only when it differs from the stored one (D1 write budget). */
export async function noteIfChanged(db: D1Database, row: AgentRow, note: string, now: number) {
  if (row.note === note) return
  await db.prepare('UPDATE agents SET note = ?2, updated_at = ?3 WHERE account = ?1').bind(row.account, note, now).run()
  row.note = note
}

/** Saves the outage state, only when it changed (D1 write budget: at most three writes per outage). */
export async function outageIfChanged(db: D1Database, row: AgentRow, since: number | null, told: boolean) {
  if (row.failing_since === since && (row.failing_told === 1) === told) return
  await db.prepare('UPDATE agents SET failing_since = ?2, failing_told = ?3 WHERE account = ?1').bind(row.account, since, told ? 1 : 0).run()
  row.failing_since = since
  row.failing_told = told ? 1 : 0
}

/** Equity at the first tick of each UTC day; one write per agent per day. */
export async function dayStart(db: D1Database, row: AgentRow, equityNow: number, now: Date): Promise<number> {
  const day = now.toISOString().slice(0, 10)
  if (row.day === day && row.day_equity !== null) return row.day_equity
  await db.prepare('UPDATE agents SET day = ?2, day_equity = ?3 WHERE account = ?1').bind(row.account, day, equityNow).run()
  row.day = day
  row.day_equity = equityNow
  return equityNow
}

/** Switches who trades with the key. Autopilot starts it; Ask first keeps whether it was running, or still closing after Stop. */
export const setMode = (db: D1Database, account: number, mode: AgentMode, status: 'running' | 'stopped', note: string, now: number) =>
  db.prepare("UPDATE agents SET mode = ?2, status = ?3, stopping = CASE WHEN ?3 = 'running' THEN 0 ELSE stopping END, note = ?4, failing_since = NULL, failing_told = 0, updated_at = ?5 WHERE account = ?1").bind(account, mode, status, note, now).run()

/** Written only when it changed: once a day while the balance is enough (D1 write budget). */
export async function setHolderDay(db: D1Database, row: Pick<AgentRow, 'account' | 'holder_day'>, day: string | null) {
  if (row.holder_day === day) return
  await db.prepare('UPDATE agents SET holder_day = ?2 WHERE account = ?1').bind(row.account, day).run()
  row.holder_day = day
}

/** The rule and limits for every browser and the cron. */
export const setRule = (db: D1Database, account: number, rule: string, limits: string, now: number) =>
  db.prepare('UPDATE agents SET rule = ?2, limits = ?3, updated_at = ?4 WHERE account = ?1').bind(account, rule, limits, now).run()

/** The key's lock as Lighter shows it after "Lock again"; written only when it changed. */
export async function lockIfChanged(db: D1Database, row: AgentRow, markets: number[], validUntil: number, now: number) {
  const m = JSON.stringify(markets)
  if (row.markets === m && row.valid_until === validUntil) return
  await db.prepare('UPDATE agents SET markets = ?2, valid_until = ?3, updated_at = ?4 WHERE account = ?1').bind(row.account, m, validUntil, now).run()
  row.markets = m
  row.valid_until = validUntil
}

/** "Remove agent": the row goes, and the key is remembered so no browser copy can save it back. */
export const removeAgent = (db: D1Database, account: number, pubkey: string, now: number) =>
  db.batch([
    db.prepare('INSERT OR IGNORE INTO removed_keys (account, pubkey, at) VALUES (?, ?, ?)').bind(account, pubkey, now),
    db.prepare('DELETE FROM guards WHERE account = ?').bind(account),
    db.prepare('DELETE FROM agents WHERE account = ?').bind(account),
  ])

export const wasRemoved = (db: D1Database, account: number, pubkey: string) =>
  db.prepare('SELECT 1 AS hit FROM removed_keys WHERE account = ? AND pubkey = ?').bind(account, pubkey).first<{ hit: number }>().then((r) => r !== null)

export const addReceipt = (db: D1Database, account: number, r: Receipt) =>
  db.prepare('INSERT INTO receipts (account, at, body) VALUES (?, ?, ?)').bind(account, r.at, JSON.stringify(r)).run()

export const recentReceipts = (db: D1Database, account: number, limit = 20) =>
  db
    .prepare('SELECT body FROM receipts WHERE account = ? ORDER BY at DESC LIMIT ?')
    .bind(account, limit)
    .all<{ body: string }>()
    .then((r) => r.results.map((x) => JSON.parse(x.body) as Receipt))

// Telegram. A code lives 15 minutes and works once; making a new one drops the account's older codes.

export const putLinkCode = (db: D1Database, code: string, account: number, expires: number, now: number) =>
  db.batch([
    db.prepare('DELETE FROM telegram_links WHERE account = ? OR expires < ?').bind(account, now),
    db.prepare('INSERT INTO telegram_links (code, account, expires) VALUES (?, ?, ?)').bind(code, account, expires),
  ])

/** Uses a code: returns its account and deletes it, or null when it is unknown or expired. */
export async function takeLinkCode(db: D1Database, code: string, now: number): Promise<number | null> {
  const row = await db.prepare('SELECT account, expires FROM telegram_links WHERE code = ?').bind(code).first<{ account: number; expires: number }>()
  if (!row) return null
  await db.prepare('DELETE FROM telegram_links WHERE code = ?').bind(code).run()
  return row.expires >= now ? row.account : null
}

/** One chat follows one agent: linking a chat moves it off any agent it followed before. */
export const linkChat = (db: D1Database, account: number, chatId: string) =>
  db.batch([
    db.prepare('UPDATE agents SET chat_id = NULL WHERE chat_id = ? AND account != ?').bind(chatId, account),
    db.prepare('UPDATE agents SET chat_id = ? WHERE account = ?').bind(chatId, account),
  ])

export const agentByChat = (db: D1Database, chatId: string) => db.prepare('SELECT * FROM agents WHERE chat_id = ?').bind(chatId).first<AgentRow>()

/**
 * Every chat whose agent depends on the courier: on Autopilot, running or stopped, or in Ask first with a
 * position our server has to close.
 */
export const serverChats = (db: D1Database) =>
  db
    .prepare(`SELECT DISTINCT chat_id FROM agents WHERE chat_id IS NOT NULL AND (mode = 'server' OR ${HAS_GUARD})`)
    .all<{ chat_id: string }>()
    .then((r) => r.results.map((x) => x.chat_id))

// The daily summary. See daily-summary.ts.

/** Agents whose chat may still get this New York day's summary. */
export const summaryAgents = (db: D1Database, day: string) =>
  db
    .prepare(
      `SELECT * FROM agents WHERE chat_id IS NOT NULL AND summary_off = 0 AND (summary_day IS NULL OR summary_day != ?)
       AND NOT EXISTS (SELECT 1 FROM telegram_muted m WHERE m.chat_id = agents.chat_id)`,
    )
    .bind(day)
    .all<AgentRow>()
    .then((r) => r.results)

/** Marks the day as handled. False when another minute already did. */
export const claimSummary = (db: D1Database, account: number, day: string) =>
  db.prepare('UPDATE agents SET summary_day = ?1 WHERE account = ?2 AND (summary_day IS NULL OR summary_day != ?1)').bind(day, account).run().then((r) => r.meta.changes === 1)

export const setSummaryOff = (db: D1Database, account: number, off: boolean) =>
  db.prepare('UPDATE agents SET summary_off = ? WHERE account = ?').bind(off ? 1 : 0, account).run()

// /stop and /resume: a muted chat gets no message the bot sends on its own, and still gets replies to its commands.
export const muteChat = (db: D1Database, chatId: string, now: number) =>
  db.prepare('INSERT INTO telegram_muted (chat_id, muted_at) VALUES (?, ?) ON CONFLICT (chat_id) DO NOTHING').bind(chatId, now).run()

export const unmuteChat = (db: D1Database, chatId: string) => db.prepare('DELETE FROM telegram_muted WHERE chat_id = ?').bind(chatId).run()

export const isMuted = async (db: D1Database, chatId: string) =>
  (await db.prepare('SELECT 1 AS m FROM telegram_muted WHERE chat_id = ?').bind(chatId).first<{ m: number }>()) !== null

// The shared market note: one row, and the dollars spent on it per UTC day.

export type NoteRow = {
  text: string
  source: 'ai' | 'code'
  paused: number
  facts: string
  snapshot: string
  read_at: number
  made_at: number
  /** OffRouter receipt id of an AI note, null for a note code wrote. */
  receipt: string | null
}

export const getNote = (db: D1Database) => db.prepare('SELECT * FROM market_note WHERE id = 1').first<NoteRow>()

export const usdOn = (db: D1Database, day: string) =>
  db.prepare('SELECT usd FROM ai_spend WHERE day = ?').bind(day).first<{ usd: number }>().then((r) => r?.usd ?? 0)

/** Stores the note and books its dollars in one batch; the spend row is written only when something was spent. */
export function putNote(db: D1Database, n: Omit<NoteRow, 'made_at'>, usd: number, day: string, now: number) {
  const note = db
    .prepare(
      `INSERT INTO market_note (id, text, source, paused, facts, snapshot, read_at, made_at, receipt) VALUES (1, ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)
       ON CONFLICT (id) DO UPDATE SET text = ?1, source = ?2, paused = ?3, facts = ?4, snapshot = ?5, read_at = ?6, made_at = ?7, receipt = ?8`,
    )
    .bind(n.text, n.source, n.paused, n.facts, n.snapshot, n.read_at, now, n.receipt)
  if (!(usd > 0)) return db.batch([note])
  const book = db.prepare('INSERT INTO ai_spend (day, usd) VALUES (?1, ?2) ON CONFLICT (day) DO UPDATE SET usd = usd + ?2').bind(day, usd)
  return db.batch([note, book])
}
