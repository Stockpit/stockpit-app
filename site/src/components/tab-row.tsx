import type { KeyboardEvent, ReactNode } from 'react'

export type Tab = { id: string; label: ReactNode; /** Only on phones, where the trades have no column of their own. */ phone?: boolean }

/** A row of tabs: the arrow keys move between them, like the tabs of a desktop app. */
export function TabRow({ label, tabs, open, onOpen, panel, end }: { label: string; tabs: Tab[]; open: string; onOpen: (id: string) => void; panel: string; /** The pane's buttons, at the far end. */ end: ReactNode }) {
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
    if (!step) return
    const buttons = [...e.currentTarget.querySelectorAll<HTMLButtonElement>('[role=tab]')].filter((b) => b.offsetParent)
    const next = buttons[(buttons.indexOf(document.activeElement as HTMLButtonElement) + step + buttons.length) % buttons.length]
    next.focus()
    next.click()
  }
  return (
    <div className="term-tabs">
      <div role="tablist" aria-label={label} onKeyDown={onKey}>
      {tabs.map((t) => (
        <button key={t.id} type="button" role="tab" className={t.phone ? 'is-phone' : undefined} aria-selected={open === t.id} aria-controls={panel} tabIndex={open === t.id ? 0 : -1} onClick={() => onOpen(t.id)}>
          {t.label}
        </button>
      ))}
      </div>
      <div className="term-pane-buttons">{end}</div>
    </div>
  )
}
