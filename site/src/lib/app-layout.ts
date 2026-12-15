// How /app is arranged on a wide screen: the size each pane was dragged to and which panes are put away. Kept in this
// browser, so the screen opens the way it was left (owner, 15 Dec 2026: drag, minimize and maximize like GMGN).

/** The panes with an edge to drag: the trades beside the chart, the tabs below it, and the agent's panel on the right. */
export type Pane = 'trades' | 'below' | 'side'

export type AppLayout = { size: Partial<Record<Pane, number>>; hidden: Pane[] }

/** Pixels; `start` is the size before anyone drags. The stylesheet also keeps room for the chart on small screens. */
export const paneSizes: Record<Pane, { min: number; max: number; start: number }> = {
  trades: { min: 220, max: 720, start: 326 },
  below: { min: 120, max: 720, start: 240 },
  side: { min: 260, max: 520, start: 300 },
}

export const resized = (l: AppLayout, pane: Pane, px: number): AppLayout => {
  const { min, max } = paneSizes[pane]
  return { ...l, size: { ...l.size, [pane]: Math.round(Math.min(max, Math.max(min, px))) } }
}

export const unsized = (l: AppLayout, pane: Pane): AppLayout => ({ ...l, size: { ...l.size, [pane]: undefined } })

export const withHidden = (l: AppLayout, pane: Pane, hidden: boolean): AppLayout => {
  const others = l.hidden.filter((p) => p !== pane)
  return { ...l, hidden: hidden ? [...others, pane] : others }
}

/** The saved layout; anything that is not one of ours is dropped. */
export function layoutFrom(saved: string | null): AppLayout {
  const start: AppLayout = { size: {}, hidden: [] }
  try {
    const raw = JSON.parse(saved ?? 'null') as Partial<AppLayout> | null
    if (!raw) return start
    return (Object.keys(paneSizes) as Pane[]).reduce((l, pane) => {
      const px = raw.size?.[pane]
      const sized = typeof px === 'number' && Number.isFinite(px) ? resized(l, pane, px) : l
      return Array.isArray(raw.hidden) && raw.hidden.includes(pane) ? withHidden(sized, pane, true) : sized
    }, start)
  } catch {
    return start
  }
}
