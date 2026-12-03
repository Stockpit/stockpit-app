import { AnimatePresence, motion, useMotionValue, useReducedMotion, useScroll, useSpring, useTransform } from 'motion/react'
import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { CountUp } from '@/components/count-up'
import { SectionLabel } from '@/components/section-label'
import { SplitTextReveal } from '@/components/split-text-reveal'
import type { MarketsState } from '@/data/use-stock-markets'
import { usd, usdCompact } from '@/lib/format-number'
import { EASE_OUT_EXPO, INTRO_DELAY } from '@/lib/motion-timing'

const ROTATE_MS = 2200
const FALLBACK_SYMBOLS = ['NVDA', 'TSLA', 'SPY', 'AAPL']

// The film of candles opens out of a small window, then sinks and zooms as the page scrolls while the
// copy rises away. "It trades NVDA / TSLA / ..." cycles through the live top markets by volume.
export function HeroSection({ board }: { board: MarketsState }) {
  const ref = useRef<HTMLElement>(null)
  const reduce = useReducedMotion()
  const symbols = board.markets.length > 0 ? board.markets.slice(0, 8).map((m) => m.symbol) : FALLBACK_SYMBOLS
  const [wordIndex, setWordIndex] = useState(0)

  const { scrollYProgress } = useScroll({ target: ref, offset: ['start start', 'end start'] })
  const mediaScale = useTransform(scrollYProgress, [0, 1], [1, 1.2])
  const mediaY = useTransform(scrollYProgress, [0, 1], ['0%', '18%'])
  const copyY = useTransform(scrollYProgress, [0, 1], ['0%', '-35%'])
  const copyOpacity = useTransform(scrollYProgress, [0, 0.7], [1, 0])

  // The film leans slightly against the mouse.
  const px = useSpring(useMotionValue(0), { stiffness: 60, damping: 20 })
  const py = useSpring(useMotionValue(0), { stiffness: 60, damping: 20 })
  const onMove = (e: PointerEvent<HTMLElement>) => {
    if (e.pointerType !== 'mouse') return
    px.set((e.clientX / window.innerWidth - 0.5) * -30)
    py.set((e.clientY / window.innerHeight - 0.5) * -20)
  }

  useEffect(() => {
    if (reduce) return
    const id = window.setInterval(() => setWordIndex((i) => i + 1), ROTATE_MS)
    return () => window.clearInterval(id)
  }, [reduce])
  const word = symbols[wordIndex % symbols.length]
  const n = board.markets.length

  return (
    <section id="top" ref={ref} className="hero" onPointerMove={onMove}>
      <motion.div
        className="hero-media"
        initial={{ clipPath: 'inset(22% 30% 22% 30%)' }}
        animate={{ clipPath: 'inset(0% 0% 0% 0%)' }}
        transition={{ duration: 1.6, ease: EASE_OUT_EXPO, delay: INTRO_DELAY }}
      >
        <motion.div style={{ scale: mediaScale, y: mediaY }} className="hero-media-inner">
          <motion.div
            className="h-full w-full"
            style={{ x: px, y: py }}
            initial={{ scale: 1.5 }}
            animate={{ scale: 1.08 }}
            transition={{ duration: 2.2, ease: EASE_OUT_EXPO, delay: INTRO_DELAY }}
          >
            {reduce ? (
              <img src="/media/hero-poster.webp" alt="" />
            ) : (
              <video src="/media/hero.mp4" poster="/media/hero-poster.webp" autoPlay muted loop playsInline preload="auto" aria-hidden />
            )}
          </motion.div>
        </motion.div>
      </motion.div>

      <motion.div className="hero-copy" style={{ y: copyY, opacity: copyOpacity }}>
        <div className="hero-top">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 1, ease: EASE_OUT_EXPO, delay: INTRO_DELAY + 0.9 }}
          >
            <SectionLabel>AI agent · Stock perps</SectionLabel>
            <p className="hero-rotator" aria-live="polite">
              <span>It trades</span>{' '}
              <span className="hero-rotator-window">
                <AnimatePresence mode="popLayout" initial={false}>
                  <motion.em
                    key={wordIndex}
                    className="accent-text"
                    initial={{ y: '100%', opacity: 0, filter: 'blur(8px)' }}
                    animate={{ y: '0%', opacity: 1, filter: 'blur(0px)' }}
                    exit={{ y: '-100%', opacity: 0, filter: 'blur(8px)' }}
                    transition={{ duration: 0.7, ease: EASE_OUT_EXPO }}
                  >
                    {word}
                  </motion.em>
                </AnimatePresence>
              </span>
            </p>
          </motion.div>
          <motion.p
            className="hero-side"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 1, ease: EASE_OUT_EXPO, delay: INTRO_DELAY + 1.05 }}
          >
            An AI agent that watches {n > 0 ? `all ${n} stock perps` : 'every stock perp'} on Lighter and tells you what it sees. Your rule,
            in plain words, decides every trade, day and night, weekends included. <strong>It can open and close positions. It can never withdraw your money.</strong>
          </motion.p>
        </div>

        <h1 className="hero-title" aria-label="AI trades with your rule.">
          <SplitTextReveal text="AI trades" by="chars" onMount hoverLetters delay={INTRO_DELAY + 0.35} />
          <SplitTextReveal text="with your rule." by="chars" onMount className="is-serif" unitClassName="accent-text" delay={INTRO_DELAY + 0.6} />
        </h1>
      </motion.div>
    </section>
  )
}

// Live board totals under the hero. Each number counts up the first time it is seen.
export function StatsStrip({ board }: { board: MarketsState }) {
  const live = board.markets.length > 0
  const volume = board.markets.reduce((s, m) => s + m.volumeUsd, 0)
  const oi = board.markets.reduce((s, m) => s + m.openInterestUsd, 0)
  const nvda = board.markets.find((m) => m.symbol === 'NVDA')
  const none = <span className="text-base font-normal text-muted">no data yet</span>
  return (
    <dl className="wrap">
      <div className="stats">
        <div>
          <dt>Stock perps live</dt>
          <dd>{live ? <CountUp value={board.markets.length} format={(v) => String(Math.round(v))} /> : none}</dd>
        </div>
        <div>
          <dt>Volume 24h</dt>
          <dd>{live ? <CountUp value={volume} format={usdCompact} /> : none}</dd>
        </div>
        <div>
          <dt>Open interest</dt>
          <dd>{live ? <CountUp value={oi} format={usdCompact} /> : none}</dd>
        </div>
        <div>
          <dt>NVDA perp</dt>
          <dd>{nvda ? <CountUp value={nvda.price} format={usd} /> : none}</dd>
        </div>
      </div>
    </dl>
  )
}
