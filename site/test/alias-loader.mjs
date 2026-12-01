// Lets `node --test` resolve the app's `@/` imports the way Vite does (tsconfig paths: @/* -> src/*).
import { register } from 'node:module'

register(
  'data:text/javascript,' +
    encodeURIComponent(`
const src = new URL('../src/', ${JSON.stringify(import.meta.url)})
export async function resolve(spec, ctx, next) {
  if (!spec.startsWith('@/')) return next(spec, ctx)
  const base = new URL(spec.slice(2), src).href
  for (const url of [base, base + '.ts', base + '.tsx']) {
    try { return await next(url, ctx) } catch {}
  }
  return next(base, ctx)
}`),
)
