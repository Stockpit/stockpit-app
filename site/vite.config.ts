import path from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': path.resolve(import.meta.dirname, 'src') } },
  // Candles go through our own origin: in production functions/lighter/candles.ts relays Lighter /candles with a 60 s
  // shared cache; in dev this proxy stands in.
  server: {
    proxy: {
      // "Run on its own" lives in the agent Worker (../agent, `npm run dev` there). In production it is routed under the
      // site's own domain, so the browser only ever calls its own origin.
      '/api/agent': { target: 'http://localhost:8797', changeOrigin: true },
      '/lighter': {
        target: 'https://api.rh.lighter.xyz',
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/lighter/, '/api/v1'),
      },
    },
  },
})
