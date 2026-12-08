import { MAX_ALERTS_PER_CHAT, type AlertStep, type FundingAlert } from './funding-alerts.ts'

// D1 rows for funding alerts (migrations/0007_funding_alerts.sql). Writes happen only when a chat sets or removes an
// alert, or when an alert's armed flag flips: D1 writes are shared with other products.

type AlertRow = { chat_id: string; symbol: string; apr: number; armed: number }
const toAlert = (r: AlertRow): FundingAlert => ({ chatId: r.chat_id, symbol: r.symbol, apr: r.apr, armed: r.armed === 1 })

export const allAlerts = (db: D1Database) =>
  db
    .prepare('SELECT chat_id, symbol, apr, armed FROM funding_alerts')
    .all<AlertRow>()
    .then((r) => r.results.map(toAlert))

export const chatAlerts = (db: D1Database, chatId: string) =>
  db
    .prepare('SELECT chat_id, symbol, apr, armed FROM funding_alerts WHERE chat_id = ? ORDER BY created_at')
    .bind(chatId)
    .all<AlertRow>()
    .then((r) => r.results.map(toAlert))

/** Sets or replaces a chat's alert on one symbol. False when the chat already has the most alerts on other symbols. */
export async function putAlert(db: D1Database, chatId: string, symbol: string, apr: number, now: number): Promise<boolean> {
  const mine = await chatAlerts(db, chatId)
  if (!mine.some((a) => a.symbol === symbol) && mine.length >= MAX_ALERTS_PER_CHAT) return false
  await db
    .prepare(
      `INSERT INTO funding_alerts (chat_id, symbol, apr, armed, created_at) VALUES (?1, ?2, ?3, 1, ?4)
       ON CONFLICT (chat_id, symbol) DO UPDATE SET apr = ?3, armed = 1`,
    )
    .bind(chatId, symbol, apr, now)
    .run()
  return true
}

export const removeAlert = (db: D1Database, chatId: string, symbol: string) =>
  db.prepare('DELETE FROM funding_alerts WHERE chat_id = ? AND symbol = ?').bind(chatId, symbol).run()

/** Stores the armed flag of every alert that changed in one check, in one batch. */
export function saveSteps(db: D1Database, steps: AlertStep[]) {
  if (!steps.length) return Promise.resolve([])
  return db.batch(
    steps.map((s) => db.prepare('UPDATE funding_alerts SET armed = ? WHERE chat_id = ? AND symbol = ?').bind(s.armed ? 1 : 0, s.alert.chatId, s.alert.symbol)),
  )
}
