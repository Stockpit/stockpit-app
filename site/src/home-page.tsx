import { MotionConfig } from 'motion/react'
import { CustomCursor } from '@/components/custom-cursor'
import { MagneticLink } from '@/components/magnetic-link'
import { ScrollLitParagraph } from '@/components/scroll-lit-paragraph'
import { SectionLabel } from '@/components/section-label'
import { VelocityMarquee } from '@/components/velocity-marquee'
import { useStockMarkets } from '@/data/use-stock-markets'
import { useSmoothScroll } from '@/hooks/use-smooth-scroll'
import { AgentSection } from '@/sections/agent-section'
import { HeroSection, StatsStrip } from '@/sections/hero-section'
import { KeyLockSection } from '@/sections/key-lock-section'
import { MarketsSection } from '@/sections/markets-section'
import { ModesSection } from '@/sections/modes-section'
import { OwnAgentSection } from '@/sections/own-agent-section'
import { ClosingSection, SiteFooter } from '@/sections/site-footer'
import { IntroCurtain, SiteHeader } from '@/sections/site-header'

export function HomePage() {
  useSmoothScroll()
  const board = useStockMarkets()
  const more = board.markets.length > 3 ? ` and ${board.markets.length - 3} more stock perps` : ' and more stock perps'
  const manifesto =
    `Set your rule once. The agent trades NVDA, TSLA, SPY${more} on Lighter Robinhood, day and night, ` +
    'weekends included. It can open and close positions. It cannot withdraw a cent: Lighter refuses it.'

  return (
    // reducedMotion="user": motion drops transforms when the OS asks for less motion
    <MotionConfig reducedMotion="user">
      <IntroCurtain />
      <CustomCursor />
      <SiteHeader />
      <main>
        <HeroSection board={board} />
        <StatsStrip board={board} />

        <section className="manifesto wrap">
          <SectionLabel>What it does</SectionLabel>
          <div>
            <ScrollLitParagraph text={manifesto} className="manifesto-text" />
            <MagneticLink href="#key-lock" className="pill-btn mt-12" cursor="Read">
              How withdrawals are blocked →
            </MagneticLink>
          </div>
        </section>

        <VelocityMarquee markets={board.markets} />
        <MarketsSection board={board} />
        <AgentSection />
        <ModesSection />
        <KeyLockSection />
        <OwnAgentSection />
        <ClosingSection />
      </main>
      <SiteFooter />
    </MotionConfig>
  )
}
