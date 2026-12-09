import { motion } from 'motion/react'
import { BrandMark } from '@/components/brand-mark'
import { BuiltOnRow } from '@/components/offrouter-proof'
import { MagneticLink } from '@/components/magnetic-link'
import { RollText } from '@/components/roll-text'
import { SectionLabel } from '@/components/section-label'
import { SocialLinks } from '@/components/social-links'
import { SplitTextReveal } from '@/components/split-text-reveal'
import { EASE_OUT_EXPO } from '@/lib/motion-timing'
import { sectionLinks } from '@/sections/site-header'

export function ClosingSection() {
  return (
    <section className="cta wrap">
      <SectionLabel>Start</SectionLabel>
      <h2 className="cta-title" aria-label="Set your rule. Let it run.">
        <SplitTextReveal text="Set your rule." by="chars" hoverLetters stagger={0.025} />
        <SplitTextReveal text="Let it run." by="chars" className="is-serif" unitClassName="accent-text" stagger={0.025} delay={0.3} />
      </h2>
      <p className="lead text-center">
        Connect a wallet, lock a key to your markets and write your rule. Approve each trade, or let it run on its own.
      </p>
      <MagneticLink href="/app" className="circle-btn is-big accent-fill" cursor="Go">
        Open app
      </MagneticLink>
    </section>
  )
}

export function SiteFooter({ home = true }: { home?: boolean }) {
  return (
    <footer className="footer">
      <div className="wrap footer-inner pt-20">
        <div className="grid gap-10 md:grid-cols-[2fr_1fr]">
          <div className="grid content-start gap-5">
            <BrandMark />
            <p className="max-w-md text-sm leading-relaxed text-muted">
              Market data is read live from Lighter Robinhood mainnet. Perps can be liquidated and you can lose your margin.
              Nothing here is investment advice.
            </p>
            <BuiltOnRow size="sm" />
          </div>
          <nav aria-label="Sections" className="grid content-start gap-2">
            <SectionLabel>Site</SectionLabel>
            {[{ href: '/app', label: 'App' }, ...sectionLinks(home), { href: '/api', label: 'API' }].map(({ href, label }) => (
              <a key={href} href={href} className="roll-host w-fit">
                <RollText text={label} />
              </a>
            ))}
          </nav>
        </div>
        <motion.span
          aria-hidden="true"
          className="footer-word accent-text"
          initial={{ y: '40%', opacity: 0 }}
          whileInView={{ y: '0%', opacity: 1 }}
          viewport={{ once: true }}
          transition={{ duration: 1.4, ease: EASE_OUT_EXPO }}
        >
          Stockpit
        </motion.span>
        <div className="mt-6 flex items-center justify-between gap-4 border-t border-line py-5 font-mono text-[11px] uppercase tracking-[0.08em] text-muted">
          <span>© 2026 Stockpit</span>
          <SocialLinks />
          <button type="button" className="roll-host" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}>
            <RollText text="Back to top ↑" />
          </button>
        </div>
      </div>
    </footer>
  )
}
