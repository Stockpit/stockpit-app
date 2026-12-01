import { FadeUp } from '@/components/fade-up'
import { ParallaxImage } from '@/components/parallax-image'
import { SectionHeading } from '@/components/section-heading'

// How a rule written in words becomes a fixed rule. Marked as an example: Stockpit has placed no trade for a user yet.
const PARSED: [string, string][] = [
  ['Market', 'NVDA · perp #15'],
  ['Side', 'Short'],
  ['Enter when', 'Funding above 15.00% / yr'],
  ['Size cap', '$500 position'],
  ['Stop', 'Loss of 5% on the position'],
  ['Checked', 'Before signing, again before sending'],
]

export function AgentSection() {
  return (
    <section id="agent" className="section bg-paper">
      <div className="wrap">
        <SectionHeading label="The agent" title="Your rule in words," accent="hard numbers out.">
          You write the rule the way you'd say it. Before anything runs, you see exactly how the agent read it, and it only
          trades inside those numbers. Every order comes with its reason and a receipt.
        </SectionHeading>
      </div>

      <ParallaxImage
        src="/media/agent-chip.webp"
        alt="A chip with a candlestick chart on its top, traces wired to NVDA, AAPL, TSLA and SPY tiles"
        width={2752}
        height={1536}
        className="h-[62svh] md:h-[88svh]"
      />

      <div className="wrap mt-20 grid gap-12 lg:grid-cols-12 lg:gap-16">
        <FadeUp className="lg:col-span-5">
          <p className="section-label">
            <span aria-hidden>(</span>You write<span aria-hidden>)</span>
          </p>
          <p className="mt-6 font-serif text-[clamp(30px,3.4vw,52px)] italic leading-[1.1] tracking-[-0.02em]">
            “Short NVDA when funding is above 15% a year. At most $500. Stop if I lose 5%.”
          </p>
        </FadeUp>

        <FadeUp delay={0.2} className="lg:col-span-7">
          <p className="section-label">
            <span aria-hidden>(</span>The agent reads<span aria-hidden>)</span>
          </p>
          <dl className="mt-6 border-t border-line">
            {PARSED.map(([k, v]) => (
              <div key={k} className="flex items-baseline justify-between gap-6 border-b border-line py-4">
                <dt className="font-mono text-xs uppercase tracking-[0.12em] text-muted">{k}</dt>
                <dd className="text-right text-lg font-semibold tracking-[-0.01em] sm:text-xl">{v}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-4 text-xs text-muted">An example of the format. Stockpit has not placed a trade for anyone yet.</p>
        </FadeUp>
      </div>
    </section>
  )
}
