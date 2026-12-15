import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/geist'
import '@fontsource-variable/geist-mono'
import '@fontsource-variable/newsreader/wght-italic.css'
import '@/index.css'
import { HomePage } from '@/home-page'
import { AgentPage } from '@/pages/agent-page'
import { ApiPage } from '@/pages/api-page'
import { DocsPage } from '@/pages/docs-page'
import { AppPage } from '@/pages/app-page'
import { MarketsPage } from '@/pages/markets-page'
import { RoadmapPage } from '@/pages/roadmap-page'
import { SecurityPage } from '@/pages/security-page'
import { StatsPage } from '@/pages/stats-page'
import { TokenPage } from '@/pages/token-page'
import { TOKEN_LIVE } from '@/data/stockpit-token'

// One bundle, one page per path. Cloudflare Pages serves index.html for every path that is not a file.
function page() {
  const path = window.location.pathname.replace(/\/+$/, '')
  if (path === '/app') return <AppPage />
  if (path === '/markets') return <MarketsPage />
  if (path === '/security') return <SecurityPage />
  if (path === '/api') return <ApiPage />
  if (path === '/docs') return <DocsPage />
  if (path === '/stats') return <StatsPage />
  if (path === '/roadmap') return <RoadmapPage />
  // Before launch /token is the home page, like any unknown path.
  if (path === '/token' && TOKEN_LIVE) return <TokenPage />
  // The old OffRouter page now lives at the top of /docs; links already shared still land there.
  if (path === '/offrouter') {
    window.location.replace('/docs#docs-built')
    return null
  }
  const agent = /^\/agent\/(\d+)$/.exec(path)
  if (agent) return <AgentPage account={Number(agent[1])} />
  return <HomePage />
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {page()}
  </StrictMode>,
)
