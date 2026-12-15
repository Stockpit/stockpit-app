import { useEffect, useRef, useState, type ComponentProps, type ReactNode } from 'react'
import { MarketTable } from '@/components/market-table'

/** Whose markets these are, and how to change them where that is possible. */
export type PickerFoot = { text: string; change?: { label: string; onClick: () => void } }

type Props = ComponentProps<typeof MarketTable> & { symbol: string; foot: PickerFoot; /** Beside the name: the side held there. */ children: ReactNode }

/** The name of the market on the chart. A click opens every market with a search box, like the one on an exchange. */
export function MarketPicker({ symbol, foot, children, scan, onMarket, ...table }: Props) {
  const [open, setOpen] = useState(false)
  const [find, setFind] = useState('')
  const box = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const search = useRef<HTMLInputElement>(null)

  const close = () => {
    setOpen(false)
    setFind('')
    button.current?.focus()
  }
  useEffect(() => {
    if (!open) return
    search.current?.focus()
    const outside = (e: PointerEvent) => !box.current?.contains(e.target as Node) && !button.current?.contains(e.target as Node) && setOpen(false)
    window.addEventListener('pointerdown', outside)
    return () => window.removeEventListener('pointerdown', outside)
  }, [open])

  const typed = find.trim().toUpperCase()
  const rows = scan.rows.filter((r) => r.symbol.toUpperCase().includes(typed))
  const pick = (id: number) => {
    onMarket(id)
    close()
  }
  return (
    <>
      <h2>
        <button ref={button} type="button" className="term-symbol" aria-haspopup="dialog" aria-expanded={open} onClick={() => (open ? close() : setOpen(true))}>
          {symbol}
          <span className="sr-only">, choose another market</span>
        </button>
        {children}
      </h2>
      {open && (
        <div ref={box} className="term-picker" role="dialog" aria-label="Choose a market" onKeyDown={(e) => e.key === 'Escape' && close()}>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              if (rows[0]) pick(rows[0].id)
            }}
          >
            <input ref={search} type="search" aria-label="Find a market" placeholder="Find a market" autoComplete="off" spellCheck={false} value={find} onChange={(e) => setFind(e.target.value)} />
          </form>
          <div className="term-scroll">
            {typed && rows.length === 0 ? <p className="term-note is-alone">No market with "{find.trim()}".</p> : <MarketTable {...table} scan={{ ...scan, rows }} onMarket={pick} />}
          </div>
          <p>
            {foot.text}
            {foot.change && (
              <button
                type="button"
                className="term-link"
                onClick={() => {
                  setOpen(false)
                  foot.change?.onClick()
                }}
              >
                {foot.change.label}
              </button>
            )}
          </p>
        </div>
      )}
    </>
  )
}
