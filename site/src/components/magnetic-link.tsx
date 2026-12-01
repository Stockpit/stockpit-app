import { motion, useMotionValue, useSpring } from 'motion/react'
import type { PointerEvent, ReactNode } from 'react'

type MagneticLinkProps = { href: string; children: ReactNode; className?: string; strength?: number; cursor?: string }

// Pulls toward the pointer while hovered, springs back on leave.
export function MagneticLink({ href, children, className = '', strength = 0.35, cursor }: MagneticLinkProps) {
  const x = useSpring(useMotionValue(0), { stiffness: 180, damping: 14, mass: 0.4 })
  const y = useSpring(useMotionValue(0), { stiffness: 180, damping: 14, mass: 0.4 })
  const onMove = (e: PointerEvent<HTMLElement>) => {
    if (e.pointerType !== 'mouse') return
    const box = e.currentTarget.getBoundingClientRect()
    x.set((e.clientX - box.left - box.width / 2) * strength)
    y.set((e.clientY - box.top - box.height / 2) * strength)
  }
  const reset = () => {
    x.set(0)
    y.set(0)
  }
  return (
    <a href={href} className={`magnetic ${className}`} onPointerMove={onMove} onPointerLeave={reset} data-cursor={cursor}>
      <motion.span className="magnetic-inner" style={{ x, y }}>
        {children}
      </motion.span>
    </a>
  )
}
