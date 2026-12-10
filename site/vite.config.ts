import { readFileSync } from 'node:fs'
import path from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'
import { TOKEN_ADDRESS, tokenNoscriptHtml } from './src/data/stockpit-token.ts'

// The agent skill lives in the repo (skills/stockpit/SKILL.md) for `npx skills add`; the site also serves it at
// /SKILL.md so `hermes skills install <site>/SKILL.md` and plain fetches get the same file.
function agentSkill(): Plugin {
  const read = () => readFileSync(path.resolve(import.meta.dirname, '../skills/stockpit/SKILL.md'), 'utf8')
  return {
    name: 'stockpit-agent-skill',
    configureServer(server) {
      server.middlewares.use('/SKILL.md', (_req, res) => {
        res.setHeader('content-type', 'text/markdown; charset=utf-8')
        res.end(read())
      })
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'SKILL.md', source: read() })
    },
  }
}

// The $STOCKPIT CA in index.html's plain-HTML block, from the same setting the hero reads; nothing before launch.
function tokenCa(): Plugin {
  return { name: 'stockpit-token-ca', transformIndexHtml: (html) => html.replace('<!--token-ca-->', tokenNoscriptHtml(TOKEN_ADDRESS)) }
}

export default defineConfig({
  plugins: [react(), tailwindcss(), agentSkill(), tokenCa()],
  resolve: { alias: { '@': path.resolve(import.meta.dirname, 'src') } },
  // Candles go through our own origin: in production functions/lighter/candles.ts relays Lighter /candles with a 60 s
  // shared cache; in dev this proxy stands in.
  server: {
    proxy: {
      // "Run on its own" lives in the agent Worker (../agent, `npm run dev` there). In production it is routed under the
      // site's own domain, so the browser only ever calls its own origin. STOCKPIT_AGENT_API points dev at the live site
      // instead (e.g. https://stockpit-49n.pages.dev) to test the new page against the deployed Worker.
      '/api/agent': { target: process.env.STOCKPIT_AGENT_API ?? 'http://localhost:8797', changeOrigin: true },
      '/lighter': {
        target: 'https://api.rh.lighter.xyz',
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/lighter/, '/api/v1'),
      },
    },
  },
})
