import type { FundingHour } from '@/data/lighter-fundings'

// One bar per hour of real Lighter funding: up and gold when longs paid shorts, down and grey when shorts paid longs.
const W = 1000
const H = 120

export function FundingBars({ hours, label }: { hours: FundingHour[]; label: string }) {
  if (hours.length < 2) return <div className="grid h-[120px] place-items-center font-mono text-xs text-muted">No data yet</div>
  const top = Math.max(...hours.map((h) => Math.abs(h.pct))) || 1
  const mid = H / 2
  const step = W / hours.length
  const bar = Math.max(1, step * 0.7)
  return (
    <div role="img" aria-label={label}>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-[120px] w-full" preserveAspectRatio="none" aria-hidden="true">
        <line x1={0} x2={W} y1={mid} y2={mid} stroke="var(--color-line)" strokeWidth={1} vectorEffect="non-scaling-stroke" />
        {hours.map((h, i) => {
          const len = (Math.abs(h.pct) / top) * (mid - 4)
          return (
            <rect
              key={h.t}
              x={i * step + (step - bar) / 2}
              y={h.pct >= 0 ? mid - len : mid}
              width={bar}
              height={Math.max(len, 0.5)}
              fill={h.pct >= 0 ? 'var(--color-accent)' : 'var(--color-muted)'}
            />
          )
        })}
      </svg>
    </div>
  )
}
