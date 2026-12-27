// The real migrations on an in-memory SQLite (node:sqlite) behind a small stand-in for the D1 calls store.ts uses.
import { readdirSync, readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'

type Arg = string | number | null

export function memoryD1(): D1Database {
  const sql = new DatabaseSync(':memory:')
  const dir = new URL('../migrations/', import.meta.url)
  for (const f of readdirSync(dir).sort()) sql.exec(readFileSync(new URL(f, dir), 'utf8'))
  const statement = (query: string, args: Arg[] = []) => ({
    bind: (...next: Arg[]) => statement(query, next),
    first: async () => (sql.prepare(query).get(...args) as unknown) ?? null,
    // Plain objects, as D1 gives them (node:sqlite rows have no prototype).
    all: async () => ({ results: sql.prepare(query).all(...args).map((r) => ({ ...r })) }),
    run: async () => {
      const { changes } = sql.prepare(query).run(...args)
      return { success: true, meta: { changes: Number(changes) } }
    },
  })
  return {
    prepare: (query: string) => statement(query),
    batch: async (list: ReturnType<typeof statement>[]) => Promise.all(list.map((s) => s.run())),
  } as unknown as D1Database
}
