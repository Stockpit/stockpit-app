import type { CarryRule } from '@/lib/agent-rule'
import { usd } from '@/lib/format-number'

/**
 * What the rule's stop and take profit mean in dollars (owner, 15 Dec 2026). They are a percent of the price, so with
 * leverage a 5% stop is a far larger part of the margin: $10 at 10x loses half of it.
 */
export function ruleInDollars({ sizeUsd, leverage, stopLossPct, takeProfitPct }: Pick<CarryRule, 'sizeUsd' | 'leverage' | 'stopLossPct' | 'takeProfitPct'>): string {
  const margin = sizeUsd / leverage
  const loss = (sizeUsd * stopLossPct) / 100
  const share = Math.round((loss / margin) * 100)
  const ofMargin = share > 100 ? 'more than that margin, so the rest comes from your free balance on Lighter' : `${share}% of that margin`
  const gain = takeProfitPct && takeProfitPct > 0 ? ` Your take profit closes at a gain of about ${usd((sizeUsd * takeProfitPct) / 100)}.` : ''
  return (
    `${usd(sizeUsd)} at ${leverage}x uses ${usd(margin)} of margin. Your stop closes at a loss of about ${usd(loss)}, ${ofMargin}.${gain} ` +
    `Our server checks the price once a minute, so in a fast move the real loss can be larger.`
  )
}
