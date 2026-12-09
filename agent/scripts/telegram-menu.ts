// Sends BOT_COMMANDS (src/telegram.ts) to Telegram as @stockpitai_bot's command menu, only when it differs from what is
// set. Run after a deploy that adds or renames a command: `npm run telegram-menu`, with the bot token in
// STOCKPIT_TELEGRAM_BOT_TOKEN (load ~/.config/tech-coin/secrets.env first). Prints commands, never the token.
import { BOT_COMMANDS } from '../src/telegram.ts'

type MenuLine = { command: string; description: string }

const token = process.env.STOCKPIT_TELEGRAM_BOT_TOKEN
if (!token) {
  console.error('STOCKPIT_TELEGRAM_BOT_TOKEN is not set.')
  process.exit(1)
}

async function call<T>(method: string, body?: unknown): Promise<T> {
  const r = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body ?? {}),
  })
  const d = (await r.json()) as { ok: boolean; result: T; description?: string }
  if (!d.ok) throw new Error(`${method}: ${d.description ?? r.status}`)
  return d.result
}

const same = (a: MenuLine[], b: MenuLine[]) =>
  a.length === b.length && a.every((x, i) => x.command === b[i].command && x.description === b[i].description)

const now = await call<MenuLine[]>('getMyCommands')
if (same(now, BOT_COMMANDS)) {
  console.log(`Menu already matches: ${BOT_COMMANDS.map((c) => `/${c.command}`).join(' ')}`)
} else {
  await call<boolean>('setMyCommands', { commands: BOT_COMMANDS })
  const after = await call<MenuLine[]>('getMyCommands')
  if (!same(after, BOT_COMMANDS)) throw new Error('Telegram did not keep the menu that was sent.')
  console.log(`Menu was: ${now.map((c) => `/${c.command}`).join(' ') || '(empty)'}`)
  console.log(`Menu now: ${after.map((c) => `/${c.command}`).join(' ')}`)
}
