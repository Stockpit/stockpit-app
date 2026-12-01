import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/geist'
import '@fontsource-variable/geist-mono'
import '@fontsource-variable/newsreader/wght-italic.css'
import '@/index.css'
import { HomePage } from '@/home-page'
import { AppPage } from '@/pages/app-page'

// One bundle, one page per path. Cloudflare Pages serves index.html for every path that is not a file.
function page() {
  const path = window.location.pathname.replace(/\/+$/, '')
  if (path === '/app') return <AppPage />
  return <HomePage />
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {page()}
  </StrictMode>,
)
