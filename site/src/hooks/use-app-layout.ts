import { useCallback, useEffect, useState } from 'react'
import { layoutFrom, resized, unsized, withHidden, type AppLayout, type Pane } from '@/lib/app-layout'

const KEY = 'stockpit.layout'

/** The one pane that fills the middle of the screen, if any. */
export type FullPane = 'chart' | 'trades' | 'below'

function saved(): AppLayout {
  try {
    return layoutFrom(localStorage.getItem(KEY))
  } catch {
    return layoutFrom(null)
  }
}

export function useAppLayout() {
  const [layout, setLayout] = useState(saved)
  // Not kept: a reload shows the whole screen again.
  const [full, setFull] = useState<FullPane | null>(null)

  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(layout))
    } catch {
      // A browser that keeps nothing still works; the layout is then for this visit only.
    }
  }, [layout])

  useEffect(() => {
    if (!full) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !document.querySelector('dialog[open]') && setFull(null)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [full])

  const hide = useCallback((pane: Pane, hidden: boolean) => {
    setFull(null)
    setLayout((l) => withHidden(l, pane, hidden))
  }, [])
  return {
    size: layout.size,
    hidden: layout.hidden,
    full,
    hide,
    toggleFull: (pane: FullPane) => setFull((now) => (now === pane ? null : pane)),
    resize: (pane: Pane, px: number) => setLayout((l) => resized(l, pane, px)),
    reset: (pane: Pane) => setLayout((l) => unsized(l, pane)),
  }
}

export type AppLayoutControls = ReturnType<typeof useAppLayout>
