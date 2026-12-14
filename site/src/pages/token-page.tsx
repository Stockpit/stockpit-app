import { MotionConfig } from 'motion/react'
import { CustomCursor } from '@/components/custom-cursor'
import { SectionLabel } from '@/components/section-label'
import { SplitTextReveal } from '@/components/split-text-reveal'
import { CaBox } from '@/components/token-ca'
import { TOKEN_ADDRESS, TOKEN_TICKER, tokenLinks } from '@/data/stockpit-token'
import { SiteFooter } from '@/sections/site-footer'
import { SiteHeader } from '@/sections/site-header'

// Official marks, the files each brand serves itself (10 Dec 2026): Blockscout's icon from blockscout.com/favicon,
// GeckoTerminal's symbol from geckoterminal.com, Pons's logo from ponsfamily.com. Never recoloured.
const LOGOS: Record<string, string> = { Blockscout: '/logos/blockscout.png', GeckoTerminal: '/logos/geckoterminal.svg', Pons: '/logos/pons.png' }

// /token: the full contract address and where to check it. main.tsx only routes here once TOKEN_LIVE. No utility,
// burns or holder perks are listed: none is switched on.
export function TokenPage() {
  return (
    <MotionConfig reducedMotion="user">
      <CustomCursor />
      <SiteHeader home={false} />
      <main className="wrap app-main sec-main">
        <div className="section-head">
          <SectionLabel>{`$${TOKEN_TICKER}`}</SectionLabel>
          <h1 className="display" aria-label={`$${TOKEN_TICKER} on Robinhood Chain.`}>
            <SplitTextReveal text={`$${TOKEN_TICKER}`} onMount />
            <SplitTextReveal text="on Robinhood Chain." onMount className="is-serif" unitClassName="accent-text" delay={0.18} />
          </h1>
          <p className="lead">This is the only contract address. Check it on the explorer before you buy anything that says Stockpit.</p>
        </div>

        <section className="sec-block" aria-labelledby="token-ca">
          <h2 id="token-ca" className="setup-title">
            Contract address
          </h2>
          <CaBox />
        </section>

        <section className="sec-block" aria-labelledby="token-check">
          <h2 id="token-check" className="setup-title">
            Check it
          </h2>
          <ul className="token-links">
            {tokenLinks(TOKEN_ADDRESS).map(([name, href]) => (
              <li key={name}>
                <a className="setup-link token-link" href={href} target="_blank" rel="noopener noreferrer">
                  <img src={LOGOS[name]} alt="" width={20} height={20} />
                  {name} ↗
                </a>
              </li>
            ))}
          </ul>
          <p className="setup-note">Stockpit itself is free and needs no token: the agent, the rule test and the app work the same without it.</p>
        </section>
      </main>
      <SiteFooter home={false} />
    </MotionConfig>
  )
}
