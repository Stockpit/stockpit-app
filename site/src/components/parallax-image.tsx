import { motion, useScroll, useTransform } from 'motion/react'
import { useRef } from 'react'
import { EASE_OUT_EXPO } from '@/lib/motion-timing'

type ParallaxImageProps = { src: string; alt: string; width: number; height: number; className?: string; depth?: number }

// Frame wipes open from the bottom when it enters, then the picture drifts slower than the page.
// The in-view check sits on an unclipped wrapper: Chrome's IntersectionObserver counts the target's own clip-path,
// so a frame that starts fully clipped would never be seen as entering.
export function ParallaxImage({ src, alt, width, height, className = '', depth = 10 }: ParallaxImageProps) {
  const ref = useRef<HTMLDivElement>(null)
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start end', 'end start'] })
  const y = useTransform(scrollYProgress, [0, 1], [`-${depth}%`, `${depth}%`])
  const rest = 1 + (depth * 2.4) / 100
  return (
    <motion.div ref={ref} className={className} initial="hidden" whileInView="shown" viewport={{ once: true, margin: '-10% 0px' }}>
      <motion.div
        className="parallax h-full"
        variants={{ hidden: { clipPath: 'inset(100% 0% 0% 0%)' }, shown: { clipPath: 'inset(0% 0% 0% 0%)' } }}
        transition={{ duration: 1.4, ease: EASE_OUT_EXPO }}
      >
        <motion.img
          src={src}
          alt={alt}
          width={width}
          height={height}
          loading="lazy"
          style={{ y }}
          variants={{ hidden: { scale: 1.5 }, shown: { scale: rest } }}
          transition={{ duration: 1.8, ease: EASE_OUT_EXPO }}
        />
      </motion.div>
    </motion.div>
  )
}
