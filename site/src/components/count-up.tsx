import { animate, useInView, useReducedMotion } from 'motion/react'
import { useEffect, useRef, useState } from 'react'

// A live number that counts up from zero the first time it scrolls into view, then follows later reads directly.
export function CountUp({ value, format }: { value: number; format: (n: number) => string }) {
  const ref = useRef<HTMLSpanElement>(null)
  const inView = useInView(ref, { once: true, margin: '0px 0px -15% 0px' })
  const reduce = useReducedMotion()
  const played = useRef(false)
  // Starts at the real value, so the number is right before it is seen, for crawlers, and if the page jumps past it.
  const [shown, setShown] = useState(value)

  useEffect(() => {
    if (!inView || played.current || reduce) {
      setShown(value)
      return
    }
    played.current = true
    const controls = animate(0, value, { duration: 1.8, ease: [0.16, 1, 0.3, 1], onUpdate: setShown })
    return () => controls.stop()
  }, [inView, value, reduce])

  return (
    <span ref={ref} className="num">
      {format(shown)}
    </span>
  )
}
