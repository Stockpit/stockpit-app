import { MotionConfig } from 'motion/react'
import { CustomCursor } from '@/components/custom-cursor'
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
import { OffRouterSection } from '@/sections/offrouter-section'
import { OwnAgentSection } from '@/sections/own-agent-section'
import { ClosingSection, SiteFooter } from '@/sections/site-footer'
import { IntroCurtain, SiteHeader } from '@/sections/site-header'

export function HomePage() {
  useSmoothScroll()
  const board = useStockMarkets()
  const more = board.markets.length > 3 ? ` and ${board.markets.length - 3} more stock perps` : ' and more stock perps'
  // What it does ends here; what it can and cannot do with the money is the Key lock section right below (owner, 4 Dec 2026).
  const manifesto = `Set your rule once. The agent trades NVDA, TSLA, SPY${more}, day and night, weekends included.`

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
          </div>
        </section>

        <KeyLockSection />
        <VelocityMarquee markets={board.markets} />
        <MarketsSection board={board} />
        <AgentSection />
        <ModesSection />
        <OwnAgentSection />
        <OffRouterSection />
        <ClosingSection />
      </main>
      <SiteFooter />
    </MotionConfig>
  )
}
