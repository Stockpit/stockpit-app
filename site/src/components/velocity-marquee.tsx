import {
  motion,
  useAnimationFrame,
  useMotionValue,
  useReducedMotion,
  useScroll,
  useSpring,
  useTransform,
  useVelocity,
  wrap,
} from 'motion/react'
import { useRef } from 'react'
import type { StockMarket } from '@/data/lighter-markets'
import { signedPct, usd } from '@/lib/format-number'

// Endless strip of live stock perps. Drifts on its own, speeds up and reverses with scroll speed.
export function VelocityMarquee({ markets, baseSpeed = 2.4 }: { markets: StockMarket[]; baseSpeed?: number }) {
  const reduce = useReducedMotion()
  const baseX = useMotionValue(0)
  const { scrollY } = useScroll()
  const velocity = useSpring(useVelocity(scrollY), { damping: 50, stiffness: 400 })
  const boost = useTransform(velocity, [0, 1000], [0, 5], { clamp: false })
  const direction = useRef(-1)
  const x = useTransform(baseX, (v) => `${wrap(-50, 0, v)}%`)

  useAnimationFrame((_, delta) => {
    if (reduce) return
    const b = boost.get()
    if (b < 0) direction.current = 1
    else if (b > 0) direction.current = -1
    baseX.set(baseX.get() + direction.current * baseSpeed * (delta / 1000) * (1 + Math.abs(b)))
  })

  const top = markets.slice(0, 12)
  if (top.length === 0) return <div className="marquee h-[clamp(104px,14vw,206px)]" />
  const row = top.map((m, i) => (
    <span key={m.id} className={`marquee-item ${i % 2 ? 'is-outline' : ''}`}>
      {m.symbol}
      <span className="marquee-price num">
        {usd(m.price)}
        <b>
          {m.changePct >= 0 ? '▲' : '▼'} {signedPct(m.changePct)}
        </b>
      </span>
    </span>
  ))
  return (
    <div className="marquee" aria-label={`Live prices: ${top.map((m) => `${m.symbol} ${usd(m.price)}`).join(', ')}`}>
      <motion.div className="marquee-track" style={{ x }} aria-hidden="true">
        {row}
        {row}
      </motion.div>
    </div>
  )
}
