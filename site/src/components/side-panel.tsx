import { useEffect, useRef, type ReactNode } from 'react'

// A panel over the page for one task: the order ticket, the rule editor, the mode switch. A native <dialog> opened as a
// modal, so focus stays inside, Esc closes it and the page behind is inert. From the right on wide screens, a sheet from
// the bottom on phones (CSS).
export function SidePanel({ open, title, wide, onClose, children }: { open: boolean; title: string; /** More room, for the setup steps. */ wide?: boolean; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) d.showModal()
    if (!open && d.open) d.close()
  }, [open])

  return (
    <dialog
      ref={ref}
      className="side-panel"
      aria-label={title}
      onClose={onClose}
      onClick={(e) => {
        // A click on the backdrop (the dialog box itself, outside its content) closes it.
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className={`side-panel-body ${wide ? 'is-wide' : ''}`} data-lenis-prevent>
        <div className="side-panel-head">
          <h2 className="side-panel-title">{title}</h2>
          <button type="button" className="setup-link" onClick={onClose}>
            Close
          </button>
        </div>
        {open && children}
      </div>
    </dialog>
  )
}
