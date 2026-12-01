import { motion } from 'motion/react'
import { Fragment, useState } from 'react'
import { EASE_OUT_EXPO } from '@/lib/motion-timing'

type SplitTextRevealProps = {
  text: string
  by?: 'chars' | 'words'
  as?: 'h1' | 'h2' | 'h3' | 'p' | 'span'
  className?: string
  delay?: number
  stagger?: number
  // Play on mount instead of when scrolled into view.
  onMount?: boolean
  // Per-letter hover: letters lift, lean and hollow out to an accent outline.
  hoverLetters?: boolean
  // Class for every moving unit. Gradient text (accent-text) must sit here: a parent's background-clip
  // does not reach transformed children.
  unitClassName?: string
}

// Each word or letter slides up out of its own mask with a slight tilt. Screen readers get the plain string.
export function SplitTextReveal({
  text,
  by = 'words',
  as = 'span',
  className = '',
  delay = 0,
  stagger,
  onMount = false,
  hoverLetters = false,
  unitClassName = '',
}: SplitTextRevealProps) {
  const Tag = motion[as]
  const step = stagger ?? (by === 'chars' ? 0.035 : 0.06)
  const trigger = onMount
    ? { initial: 'hidden', animate: 'shown' }
    : { initial: 'hidden', whileInView: 'shown', viewport: { once: true, margin: '-10% 0px' } }

  // The masks only clip while letters rise. Once the last one lands they open up (.is-revealed), so italic overhangs,
  // descenders and bold overshoots are never cut afterwards.
  const [revealed, setRevealed] = useState(false)
  const words = text.split(' ')
  const last = (by === 'chars' ? words.reduce((n, w) => n + Array.from(w).length, 0) : words.length) - 1

  let order = 0
  const mask = (unit: string, key: string) => {
    const index = order++
    return (
      <span key={key} className="split-mask" aria-hidden="true">
        <motion.span
          className={`split-unit ${unitClassName}`}
          onAnimationComplete={index === last ? (name) => name === 'shown' && setRevealed(true) : undefined}
          variants={{
            // 160% clears the mask's extra bottom room, so a hidden unit never peeks out.
            hidden: { y: '160%', rotate: 4 },
            shown: { y: '0%', rotate: 0, transition: { duration: 1, ease: EASE_OUT_EXPO, delay: delay + index * step } },
          }}
        >
          {unit}
        </motion.span>
      </span>
    )
  }

  return (
    <Tag className={`split ${hoverLetters ? 'split-hover' : ''} ${revealed ? 'is-revealed' : ''} ${className}`} aria-label={text} {...trigger}>
      {words.map((word, w) => (
        <Fragment key={w}>
          {w > 0 && ' '}
          {by === 'chars' ? (
            <span className="split-word" aria-hidden="true">
              {Array.from(word).map((char, c) => mask(char, `${w}-${c}`))}
            </span>
          ) : (
            mask(word, String(w))
          )}
        </Fragment>
      ))}
    </Tag>
  )
}
