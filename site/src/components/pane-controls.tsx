import { useRef, type KeyboardEvent, type PointerEvent } from 'react'
import type { AppLayoutControls, FullPane } from '@/hooks/use-app-layout'
import { paneSizes, type Pane } from '@/lib/app-layout'

// The edges that can be dragged and the window buttons of the terminal's panes. Wide screens only: a phone shows one
// pane at a time.

const icons = {
  minimize: 'M3.5 11.5h9',
  maximize: 'M3.5 3.5h9v9h-9z',
  restore: 'M5.5 5.5v-2h7v7h-2M3.5 5.5h7v7h-7z',
  sidePanel: 'M2.5 3.5h11v9h-11zM9.5 3.5v9',
}

export function PaneButton({ icon, label, pressed, onClick }: { icon: keyof typeof icons; label: string; pressed?: boolean; onClick: () => void }) {
  return (
    <button type="button" className="term-pane-button" aria-label={label} title={label} aria-pressed={pressed} onClick={onClick}>
      <svg viewBox="0 0 16 16" aria-hidden>
        <path d={icons[icon]} />
      </svg>
    </button>
  )
}

/** Maximize, or back to the whole screen. */
export function FullButton({ layout, pane, name }: { layout: AppLayoutControls; pane: FullPane; name: string }) {
  const isFull = layout.full === pane
  return <PaneButton icon={isFull ? 'restore' : 'maximize'} label={isFull ? 'Show all panes again' : `Maximize ${name}`} onClick={() => layout.toggleFull(pane)} />
}

const KEY_STEP = 24

/**
 * The edge of a pane: drag it, use the arrow keys, or double-click for the first size. It sits on the pane's left edge,
 * or on its top edge for the one below, so moving left or up always makes the pane larger.
 */
export function PaneEdge({ layout, pane, name }: { layout: AppLayoutControls; pane: Pane; name: string }) {
  const start = useRef<{ at: number; size: number } | null>(null)
  const upDown = pane === 'below'
  const along = (e: PointerEvent) => (upDown ? e.clientY : e.clientX)
  const sizeNow = (edge: HTMLElement) => {
    const box = edge.closest('.term')!.querySelector(`[data-pane=${pane}]`)!.getBoundingClientRect()
    return upDown ? box.height : box.width
  }
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const grow = { ArrowLeft: !upDown, ArrowUp: upDown }[e.key]
    const shrink = { ArrowRight: !upDown, ArrowDown: upDown }[e.key]
    if (!grow && !shrink) return
    e.preventDefault()
    layout.resize(pane, sizeNow(e.currentTarget) + (grow ? KEY_STEP : -KEY_STEP))
  }
  const { min, max, start: first } = paneSizes[pane]
  return (
    <div
      className={`term-edge is-${pane}`}
      role="separator"
      aria-label={`Resize ${name}`}
      aria-orientation={upDown ? 'horizontal' : 'vertical'}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={layout.size[pane] ?? first}
      tabIndex={0}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId)
        start.current = { at: along(e), size: sizeNow(e.currentTarget) }
      }}
      onPointerMove={(e) => start.current && layout.resize(pane, start.current.size + start.current.at - along(e))}
      onPointerUp={() => (start.current = null)}
      onPointerCancel={() => (start.current = null)}
      onDoubleClick={() => layout.reset(pane)}
      onKeyDown={onKey}
    />
  )
}
