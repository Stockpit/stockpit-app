import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useRef, useState, type MouseEvent } from 'react'
import { BrandMark } from '@/components/brand-mark'
import { RollText } from '@/components/roll-text'
import { SocialLinks } from '@/components/social-links'
import { TOKEN_LIVE, TOKEN_TICKER } from '@/data/stockpit-token'
import { EASE_IN_OUT, EASE_OUT_EXPO, INTRO_DELAY } from '@/lib/motion-timing'

// Pages, and the landing page's sections. A section link stays in-page on the landing page and goes back to it from
// every other page.
const NAV: { label: string; to: string; section?: boolean }[] = [
  { label: 'Markets', to: '/markets' },
  { label: 'Stats', to: '/stats' },
  { label: 'Roadmap', to: '/roadmap' },
  { label: 'Docs', to: '/docs' },
  { label: 'Security', to: '/security' },
  ...(TOKEN_LIVE ? [{ label: `$${TOKEN_TICKER}`, to: '/token' }] : []),
]
export const sectionLinks = (home: boolean) => NAV.map((n) => ({ label: n.label, href: n.section && !home ? `/${n.to}` : n.to }))

// White curtain with the wordmark that lifts off the page on first load, then the bar drops in.
export function IntroCurtain() {
  return (
    <motion.div
      className="curtain"
      aria-hidden="true"
      style={{ originY: 0 }}
      initial={{ scaleY: 1 }}
      animate={{ scaleY: 0, transition: { duration: 0.9, ease: EASE_IN_OUT, delay: 0.45 } }}
    >
      <motion.span
        className="curtain-word accent-text"
        initial={{ opacity: 0, y: 30 }}
        animate={{ opacity: [0, 1, 1, 0], y: [30, 0, 0, -30], transition: { duration: 1, times: [0, 0.35, 0.6, 1] } }}
      >
        Stockpit
      </motion.span>
    </motion.div>
  )
}

// Clear over the hero, turns into a frosted white bar once the page scrolls. Under 1000px the section links move into a
// full-screen menu behind a Menu / Close button. `home` is false on every page but the landing page.
export function SiteHeader({ home = true }: { home?: boolean }) {
  const LINKS = sectionLinks(home)
  const [scrolled, setScrolled] = useState(false)
  const [open, setOpen] = useState(false)
  const toggle = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 40)
    on()
    window.addEventListener('scroll', on, { passive: true })
    return () => window.removeEventListener('scroll', on)
  }, [])

  // While open: the page behind stays put, Escape closes, and a resize to desktop width closes it too.
  useEffect(() => {
    if (!open) return
    const root = document.documentElement
    root.style.overflow = 'hidden'
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false)
        toggle.current?.focus()
      }
    }
    const wide = window.matchMedia('(min-width: 1000px)')
    const onWide = () => wide.matches && setOpen(false)
    window.addEventListener('keydown', onKey)
    wide.addEventListener('change', onWide)
    return () => {
      root.style.overflow = ''
      window.removeEventListener('keydown', onKey)
      wide.removeEventListener('change', onWide)
    }
  }, [open])

  // Close first, then glide to the section once the page can scroll again. Links to another page just navigate.
  const go = (e: MouseEvent<HTMLAnchorElement>) => {
    if (!e.currentTarget.getAttribute('href')?.startsWith('#')) return setOpen(false)
    e.preventDefault()
    const target = document.querySelector(e.currentTarget.getAttribute('href') ?? '')
    setOpen(false)
    requestAnimationFrame(() => target?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
  }

  return (
    <>
      <motion.header
        className={`nav ${scrolled || open ? 'is-scrolled' : ''} ${open ? 'is-open' : ''}`}
        initial={{ y: -80, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ duration: 1, ease: EASE_OUT_EXPO, delay: INTRO_DELAY + 0.5 }}
      >
        <a href={home ? '#top' : '/'} aria-label="Stockpit home">
          <BrandMark />
        </a>
        <nav aria-label="Sections" className="nav-links">
          {LINKS.map((l) => (
            <a key={l.href} href={l.href} className="roll-host">
              <RollText text={l.label} />
            </a>
          ))}
        </nav>
        <div className="nav-end">
          <SocialLinks className="nav-social" />
          <a
            href="/app"
            className="nav-cta roll-host accent-fill px-5 py-3 text-[13px] font-semibold uppercase tracking-[0.06em] text-on-accent"
          >
            <RollText text="Open app" />
          </a>
        </div>
        <button
          ref={toggle}
          type="button"
          className="menu-toggle"
          aria-expanded={open}
          aria-controls="mobile-menu"
          onClick={() => setOpen((v) => !v)}
        >
          <span className="menu-toggle-label">{open ? 'Close' : 'Menu'}</span>
          <span className={`menu-toggle-icon ${open ? 'is-open' : ''}`} aria-hidden="true">
            <span />
            <span />
          </span>
        </button>
      </motion.header>

      <AnimatePresence>
        {open && (
          <motion.div
            id="mobile-menu"
            className="menu-panel"
            initial={{ clipPath: 'inset(0% 0% 100% 0%)' }}
            animate={{ clipPath: 'inset(0% 0% 0% 0%)', transition: { duration: 0.7, ease: EASE_IN_OUT } }}
            exit={{ clipPath: 'inset(0% 0% 100% 0%)', transition: { duration: 0.55, ease: EASE_IN_OUT, delay: 0.1 } }}
          >
            <nav aria-label="Sections" className="menu-links">
              {LINKS.map((l, i) => (
                <span key={l.href} className="menu-link-mask">
                  <motion.a
                    href={l.href}
                    onClick={go}
                    autoFocus={i === 0}
                    initial={{ y: '110%' }}
                    animate={{ y: '0%', transition: { duration: 0.8, ease: EASE_OUT_EXPO, delay: 0.25 + i * 0.07 } }}
                    exit={{ y: '-110%', transition: { duration: 0.4, ease: EASE_IN_OUT, delay: i * 0.03 } }}
                  >
                    <span className="menu-link-num">0{i + 1}</span>
                    {l.label}
                  </motion.a>
                </span>
              ))}
            </nav>
            <motion.a
              href="/app"
              onClick={go}
              className="menu-cta accent-fill"
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0, transition: { duration: 0.7, ease: EASE_OUT_EXPO, delay: 0.55 } }}
              exit={{ opacity: 0, transition: { duration: 0.2 } }}
            >
              Open app
            </motion.a>
            <SocialLinks className="menu-social" />
          </motion.div>
        )}
      </AnimatePresence>
    </>
  )
}
