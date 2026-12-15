import { useRef, useState, type FormEvent, type ReactNode } from 'react'
import type { CommandHint } from '@/data/command-list'
import type { ScanRow } from '@/lib/market-scan'

export type Command = {
  placeholder: string
  /** What can be typed besides a market, shown while the line is in use. */
  hints: CommandHint[]
  /** Runs a line and answers in a few words; `showPanel` when the answer is in the agent's panel. */
  run: (text: string) => { text: string; showPanel?: boolean }
}

const MAX_MARKETS = 6

/** The line at the bottom of the terminal. While it is in use, a list above it shows what can be typed. */
export function CommandLine({ command, markets, onPanel, children }: { command: Command; markets: ScanRow[]; onPanel: () => void; children: ReactNode }) {
  const [text, setText] = useState('')
  const [answer, setAnswer] = useState('')
  const [open, setOpen] = useState(false)
  const input = useRef<HTMLInputElement>(null)

  const run = (said: string) => {
    if (!said.trim()) return
    const result = command.run(said)
    setText(said)
    setAnswer(result.text)
    setOpen(false)
    if (result.showPanel) onPanel()
  }
  const fill = (said: string) => {
    setText(said)
    setAnswer('')
    input.current?.focus()
  }

  const typed = text.trim().toLowerCase()
  const found = typed ? markets.filter((m) => m.symbol.toLowerCase().startsWith(typed)).slice(0, MAX_MARKETS) : markets.slice(0, 1)
  const hints = command.hints.filter((h) => h.say.includes(typed))
  const rows = [
    ...hints.map((h) => ({ ...h, press: () => fill(h.say) })),
    ...found.map((m) => ({ say: m.symbol.toLowerCase(), does: 'Shows its chart. The agent still trades by your rule.', press: () => run(m.symbol.toLowerCase()) })),
  ]

  return (
    <footer className="term-command">
      <form
        onSubmit={(e: FormEvent) => {
          e.preventDefault()
          run(text)
        }}
        onFocus={() => setOpen(true)}
        onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setOpen(false)}
        onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}
      >
        <b aria-hidden>&gt;</b>
        <input
          ref={input}
          aria-label="Command"
          aria-describedby={open ? 'term-commands' : undefined}
          autoComplete="off"
          spellCheck={false}
          placeholder={command.placeholder}
          value={text}
          onFocus={(e) => e.currentTarget.select()}
          onChange={(e) => {
            setText(e.target.value)
            setAnswer('')
            setOpen(true)
          }}
        />
        <output aria-live="polite">{answer}</output>
        {open && rows.length > 0 && (
          <div className="term-commands" id="term-commands">
            <p>{command.hints.length > 0 ? 'Type one of these and press Enter. It does the same as the buttons.' : 'Type a market and press Enter.'}</p>
            <ul>
              {rows.map((r) => (
                <li key={r.say}>
                  {/* The line keeps the cursor, so a picked command can be changed before Enter. */}
                  <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={r.press}>
                    <code>{r.say}</code>
                    <span>{r.does}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </form>
      {children}
    </footer>
  )
}
