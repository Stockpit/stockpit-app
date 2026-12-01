import { AnimatePresence, motion, useMotionValue, useSpring } from 'motion/react'
import { useEffect, useState } from 'react'
import { useFinePointer } from '@/hooks/use-fine-pointer'

// Blend-mode dot that grows over links and into an accent disc with a word over anything with data-cursor="Word".
export function CustomCursor() {
  const enabled = useFinePointer()
  const x = useMotionValue(-100)
  const y = useMotionValue(-100)
  const sx = useSpring(x, { stiffness: 500, damping: 40, mass: 0.3 })
  const sy = useSpring(y, { stiffness: 500, damping: 40, mass: 0.3 })
  const [label, setLabel] = useState<string | null>(null)
  const [overLink, setOverLink] = useState(false)
  const [down, setDown] = useState(false)

  useEffect(() => {
    if (!enabled) return
    document.documentElement.classList.add('has-custom-cursor')
    const move = (e: PointerEvent) => {
      x.set(e.clientX)
      y.set(e.clientY)
    }
    const over = (e: PointerEvent) => {
      const target = e.target as Element | null
      setLabel(target?.closest<HTMLElement>('[data-cursor]')?.dataset.cursor || null)
      setOverLink(Boolean(target?.closest('a, button, [role=button]')))
    }
    const press = () => setDown(true)
    const release = () => setDown(false)
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerover', over)
    window.addEventListener('pointerdown', press)
    window.addEventListener('pointerup', release)
    return () => {
      document.documentElement.classList.remove('has-custom-cursor')
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerover', over)
      window.removeEventListener('pointerdown', press)
      window.removeEventListener('pointerup', release)
    }
  }, [enabled, x, y])

  if (!enabled) return null
  const size = label ? 96 : overLink ? 56 : 14
  return (
    <motion.div className={`cursor ${label ? 'cursor-labelled' : ''}`} style={{ x: sx, y: sy }} aria-hidden="true">
      <motion.div className="cursor-disc" animate={{ width: size, height: size, scale: down ? 0.8 : 1 }} transition={{ type: 'spring', stiffness: 300, damping: 24 }}>
        <AnimatePresence>
          {label && (
            <motion.span key={label} initial={{ opacity: 0, scale: 0.6 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.6 }}>
              {label}
            </motion.span>
          )}
        </AnimatePresence>
      </motion.div>
    </motion.div>
  )
}
