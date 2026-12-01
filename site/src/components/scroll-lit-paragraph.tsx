import { motion, useScroll, useTransform, type MotionValue } from 'motion/react'
import { useRef } from 'react'

function LitWord({ word, index, total, progress }: { word: string; index: number; total: number; progress: MotionValue<number> }) {
  const start = index / total
  const opacity = useTransform(progress, [start, start + 1 / total], [0.14, 1])
  return (
    <motion.span style={{ opacity }} aria-hidden="true">
      {word}{' '}
    </motion.span>
  )
}

// Words light up one by one as the paragraph scrolls through the screen.
export function ScrollLitParagraph({ text, className = '' }: { text: string; className?: string }) {
  const ref = useRef<HTMLParagraphElement>(null)
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start 0.85', 'end 0.45'] })
  const words = text.split(' ')
  return (
    <p ref={ref} className={className} aria-label={text}>
      {words.map((word, i) => (
        <LitWord key={i} word={word} index={i} total={words.length} progress={scrollYProgress} />
      ))}
    </p>
  )
}
