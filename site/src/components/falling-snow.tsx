import { useReducedMotion } from 'motion/react'
import { useEffect, useRef } from 'react'

const SPRITE = 48

/** One soft flake. The page is white, so it is ice blue: that reads on the paper and on the black candles. */
function drawFlake() {
  const flake = document.createElement('canvas')
  flake.width = flake.height = SPRITE
  const ctx = flake.getContext('2d')
  if (!ctx) return flake
  const half = SPRITE / 2
  const fill = ctx.createRadialGradient(half, half, 0, half, half, half)
  fill.addColorStop(0, 'rgba(196, 209, 229, 1)')
  fill.addColorStop(0.45, 'rgba(203, 215, 233, 0.9)')
  fill.addColorStop(1, 'rgba(214, 224, 238, 0)')
  ctx.fillStyle = fill
  ctx.fillRect(0, 0, SPRITE, SPRITE)
  return flake
}

/** Snow over the whole parent box. It stops while the box is off screen, and never starts for visitors who ask their
    device for less motion. */
export function FallingSnow() {
  const ref = useRef<HTMLCanvasElement>(null)
  const reduce = useReducedMotion()

  useEffect(() => {
    const canvas = ref.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    const sprite = drawFlake()
    let width = 0
    let height = 0
    const resize = () => {
      const ratio = Math.min(window.devicePixelRatio, 2)
      width = canvas.clientWidth
      height = canvas.clientHeight
      canvas.width = width * ratio
      canvas.height = height * ratio
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
    }
    resize()

    // x and y are shares of the box, so a resize keeps every flake in place. Bigger flakes are nearer and fall faster.
    const flakes = Array.from({ length: width < 700 ? 46 : 120 }, () => {
      const near = Math.random() ** 2
      return { x: Math.random(), y: Math.random(), radius: 2.5 + near * 5.5, speed: 22 + near * 46, sway: 8 + Math.random() * 22, phase: Math.random() * 6 }
    })

    let frame = 0
    let last = 0
    const draw = (now: number) => {
      const seconds = Math.min(0.05, (now - last) / 1000)
      last = now
      ctx.clearRect(0, 0, width, height)
      for (const f of flakes) {
        f.y += (f.speed * seconds) / height
        if (f.y > 1.03) {
          f.y = -0.03
          f.x = Math.random()
        }
        ctx.globalAlpha = 0.55 + f.radius / 18
        const x = f.x * width + Math.sin(now / 1700 + f.phase) * f.sway
        ctx.drawImage(sprite, x - f.radius, f.y * height - f.radius, f.radius * 2, f.radius * 2)
      }
      frame = requestAnimationFrame(draw)
    }
    const onScreen = new IntersectionObserver(([entry]) => {
      cancelAnimationFrame(frame)
      if (entry.isIntersecting) frame = requestAnimationFrame(draw)
    })
    onScreen.observe(canvas)
    window.addEventListener('resize', resize)
    return () => {
      cancelAnimationFrame(frame)
      onScreen.disconnect()
      window.removeEventListener('resize', resize)
    }
  }, [reduce])

  return reduce ? null : <canvas ref={ref} className="falling-snow" aria-hidden="true" />
}
