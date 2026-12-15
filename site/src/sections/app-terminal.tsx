import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { AgentFeedList } from '@/components/agent-feed-list'
import { BrandMark } from '@/components/brand-mark'
import { CommandLine, type Command } from '@/components/command-line'
import { MarketChart, type ChartLevel } from '@/components/market-chart'
import { MarketNote } from '@/components/market-note'
import { MarketTable } from '@/components/market-table'
import { FullButton, PaneButton, PaneEdge } from '@/components/pane-controls'
import { SocialLinks } from '@/components/social-links'
import { TabRow, type Tab } from '@/components/tab-row'
import type { StockMarket } from '@/data/lighter-markets'
import { noteLabel, useMarketNote } from '@/data/market-note'
import { useAppLayout, type AppLayoutControls } from '@/hooks/use-app-layout'
import type { FeedRow } from '@/lib/agent-feed'
import type { CarryRule, Side } from '@/lib/agent-rule'
import type { FilledOrder } from '@/lib/filled-orders'
import { signedPct, signedUsd, usd, usdCompact } from '@/lib/format-number'
import type { Scan } from '@/lib/market-scan'
import type { PositionFacts } from '@/lib/position-facts'
import { hourMinute } from '@/lib/us-time'
import { sectionLinks } from '@/sections/site-header'

// /app as a trading terminal (owner, 15 Dec 2026: "kaya GMGN", light): the whole screen and no page scroll. Markets on
// top, one market's chart with the agent's log beside it, one tab of details below, and the agent's panel on the right.
// The panes can be dragged wider, put away and maximized. On phones the log becomes a tab and the panel opens from the
// bottom. This file only lays it out: what to show, and everything that signs or sends, comes from agent-live and
// agent-preview.

/** The market on the chart: the one clicked last, else the one held or proposed, else the first best one, which then stays. */
export function useShownMarket(focus: number | undefined, best: number | undefined) {
  const [picked, setPicked] = useState<number | null>(null)
  const settled = useRef<number | null>(null)
  if (focus !== undefined) settled.current = focus
  else if (settled.current === null && best !== undefined) settled.current = best
  return [picked ?? settled.current, setPicked] as const
}

type Props = {
  status: { text: string; tone: 'live' | 'stopped' | 'idle' }
  /** The Lighter account or wallet in the top bar. */
  account: ReactNode
  markets: StockMarket[]
  marketsReadAt: Date | null
  scan: Scan
  rule: CarryRule
  skipped?: Map<number, string>
  shown: number | null
  onMarket: (id: number) => void
  /** The open position, if any. */
  facts: PositionFacts | null
  /** The stop of an order waiting for approval, drawn on its market. */
  proposedStop?: { market: number; price: number | null } | null
  orders: FilledOrder[]
  feed: { rows: FeedRow[]; empty: string }
  /** The tabs below the chart, before the AI note, Markets and Guide. */
  tabs: { id: string; label: string; body: ReactNode }[]
  side: ReactNode
  /** The buttons that stay in reach at the bottom of the panel. */
  sideEnd: ReactNode
  /** The same while the panel is closed (phones) or put away, beside the button that opens it. */
  bar: ReactNode
  /** What that button is called: Rule, Setup. */
  sheetLabel: string
  sheetOpen: boolean
  onSheet: (open: boolean) => void
  command: Command
  /** A short extra at the end of the bottom line: Telegram. */
  foot?: ReactNode
}

export function AppTerminal(p: Props) {
  const market = p.markets.find((m) => m.id === p.shown) ?? null
  const row = p.scan.rows.find((r) => r.id === p.shown)
  const held = p.facts && p.facts.market === p.shown ? p.facts : null
  const side: Side = held?.side ?? row?.side ?? p.rule.only ?? 'short'

  const layout = useAppLayout()
  const { size, hidden, full, hide } = layout
  const panelAway = hidden.includes('side')
  const openPanel = () => {
    hide('side', false)
    p.onSheet(true)
  }
  // "Review the order" opens the panel too, so a panel that was put away comes back with it.
  useEffect(() => {
    if (p.sheetOpen) hide('side', false)
  }, [p.sheetOpen, hide])
  const px = (n: number | undefined) => n && `${n}px`
  const sizes = { '--log-size': px(size.log), '--below-size': px(size.below), '--side-size': px(size.side) } as CSSProperties

  return (
    <div className="term" data-hidden={hidden.join(' ')} data-full={full ?? undefined} style={sizes}>
      <header className="term-top">
        <a href="/" aria-label="Stockpit home">
          <BrandMark size="sm" />
        </a>
        <nav aria-label="Site">
          {sectionLinks(false).map((l) => (
            <a key={l.href} href={l.href}>
              {l.label}
            </a>
          ))}
        </nav>
        <div className="term-top-end">
          <SocialLinks />
          <p className={`term-status is-${p.status.tone}`} role="status">
            {p.status.text}
          </p>
          {p.account}
          <PaneButton
            icon="sidePanel"
            label={panelAway ? `Show the ${p.sheetLabel.toLowerCase()} panel` : `Put away the ${p.sheetLabel.toLowerCase()} panel`}
            pressed={!panelAway}
            onClick={() => {
              hide('side', !panelAway)
              p.onSheet(false)
            }}
          />
        </div>
      </header>

      <MarketStrip scan={p.scan} rule={p.rule} skipped={p.skipped} shown={p.shown} onMarket={p.onMarket} />

      <main className="term-main">
        <h1 className="sr-only">Stockpit app</h1>
        <Quote market={market} row={row} side={side} held={held} opensAt={p.rule.enterAprPct} />
        <div className="term-mid">
          {market ? (
            <MarketChart
              market={market}
              side={side}
              levels={levelsFor(held, p.proposedStop?.market === market.id ? p.proposedStop.price : null)}
              rule={{ opens: p.rule.enterAprPct, closes: p.rule.exitAprPct }}
              orders={p.orders.filter((o) => o.market === market.id)}
              controls={
                <>
                  {hidden.includes('log') && (
                    <button type="button" onClick={() => hide('log', false)}>
                      Show log
                    </button>
                  )}
                  <FullButton layout={layout} pane="chart" name="chart" />
                </>
              }
            />
          ) : (
            <p className="term-chart term-note is-alone">Reading Lighter…</p>
          )}
          <Log feed={p.feed} onMarket={p.onMarket} layout={layout} />
        </div>
        <Below {...p} layout={layout} />
        <PaneEdge layout={layout} pane="side" name={p.sheetLabel} />
      </main>

      <Side label={p.sheetLabel} open={p.sheetOpen} onClose={() => p.onSheet(false)}>
        {p.side}
        <div className="term-side-end">{p.sideEnd}</div>
      </Side>

      <CommandLine command={p.command} markets={p.scan.rows} onPanel={() => hide('side', false)}>
        <span>{p.marketsReadAt ? `Lighter, ${hourMinute(p.marketsReadAt)}` : 'Reading Lighter…'}</span>
        {p.foot}
      </CommandLine>

      <div className="term-bar">
        <button type="button" className="term-btn" onClick={openPanel}>
          {p.sheetLabel}
        </button>
        <div>{p.bar}</div>
      </div>
    </div>
  )
}

function levelsFor(held: PositionFacts | null, proposedStop: number | null): ChartLevel[] {
  if (held)
    return [
      { at: held.stopPrice, label: 'Stop', tone: 'down' },
      { at: held.entry, label: 'Entry', tone: 'ink' },
      ...(held.profit ? [{ at: held.profit.price, label: 'Take profit', tone: 'up' as const }] : []),
    ]
  return proposedStop === null ? [] : [{ at: proposedStop, label: 'Stop', tone: 'down' }]
}

/** All markets in one line, best pay first; gold where the rule would open now. A mouse wheel moves it sideways. */
function MarketStrip({ scan, rule, skipped, shown, onMarket }: Pick<Props, 'scan' | 'rule' | 'skipped' | 'shown' | 'onMarket'>) {
  const strip = useRef<HTMLDivElement>(null)
  // The market on the chart stays in sight, also when it was picked in the table or the log.
  useEffect(() => {
    // In braces: scrollIntoView returns a promise in newer browsers, and React takes a returned value for a clean-up.
    strip.current?.querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [shown])
  return (
    <div
      ref={strip}
      className="term-strip num"
      role="group"
      aria-label="Markets, best pay first"
      onWheel={(e) => {
        if (e.deltaX === 0) e.currentTarget.scrollLeft += e.deltaY
      }}
    >
      <span>{rule.only ? `${rule.only === 'short' ? 'Shorts' : 'Longs'} collect` : 'Best pay now'}</span>
      {scan.rows.map((r) => (
        <button key={r.id} type="button" aria-pressed={r.id === shown} onClick={() => onMarket(r.id)}>
          <b>{r.symbol}</b>
          {r.carryPct !== null && (
            <span className={r.opens && !skipped?.has(r.id) ? 'is-gold' : 'is-muted'}>
              {!rule.only && `${r.side} `}
              {r.carryPct.toFixed(1)}%
            </span>
          )}
        </button>
      ))}
    </div>
  )
}

function Stat({ name, extra, children }: { name: string; extra?: boolean; children: ReactNode }) {
  return (
    <dl className={extra ? 'is-extra' : undefined}>
      <dt>{name}</dt>
      <dd>{children}</dd>
    </dl>
  )
}

/** The market on the chart in one line, and what the agent holds there. */
function Quote({ market, row, side, held, opensAt }: { market: StockMarket | null; row: Scan['rows'][number] | undefined; side: Side; held: PositionFacts | null; opensAt: number }) {
  if (!market) return <header className="term-quote" />
  const carry = held ? held.carryPct : (row?.carryPct ?? null)
  return (
    <header className="term-quote num">
      <h2>
        {market.symbol}
        {held && (
          <small className={held.side === 'short' ? 'is-down' : 'is-up'}>
            {held.side === 'short' ? 'Short' : 'Long'}
            {held.leverage !== null && ` ${held.leverage}x`}
          </small>
        )}
      </h2>
      <strong>{market.price > 0 ? usd(market.price) : 'no data yet'}</strong>
      <Stat name="24h">
        <span className={market.changePct < 0 ? 'is-down' : 'is-up'}>{signedPct(market.changePct, 1)}</span>
      </Stat>
      <Stat name={`${side === 'short' ? 'Shorts' : 'Longs'} collect`}>
        {carry === null ? 'no data yet' : <span className={carry >= opensAt ? 'is-gold' : undefined}>{carry.toFixed(1)}% a year</span>}
      </Stat>
      <Stat name="24h volume" extra>
        {usdCompact(market.volumeUsd)}
      </Stat>
      {held && (
        <>
          <Stat name="Stop" extra>
            {usd(held.stopPrice)}
          </Stat>
          <Stat name="Liquidation" extra>
            {held.liquidationPrice === null ? 'none' : usd(held.liquidationPrice)}
          </Stat>
          <p className={`term-pnl ${held.pnlUsd < 0 ? 'is-down' : 'is-up'}`}>
            <strong>{signedUsd(held.pnlUsd)}</strong>
            {held.margin ? `${signedPct(held.margin.pnlPct, 0)} on ${usd(held.margin.usd)} margin` : `${signedPct(held.pnlPct, 1)} from entry`}
          </p>
        </>
      )}
    </header>
  )
}

function Log({ feed, onMarket, layout }: Pick<Props, 'feed' | 'onMarket'> & { layout: AppLayoutControls }) {
  const [open, setOpen] = useState('agent')
  const panel = useId()
  const rows = open === 'orders' ? feed.rows.filter((r) => r.order) : feed.rows
  return (
    <section className="term-log" aria-label="Log" data-pane="log">
      <PaneEdge layout={layout} pane="log" name="log" />
      <TabRow
        label="Log"
        tabs={[
          { id: 'agent', label: 'Agent' },
          { id: 'orders', label: 'Trades' },
        ]}
        open={open}
        onOpen={setOpen}
        panel={panel}
        end={
          <>
            <PaneButton icon="minimize" label="Put away the log" onClick={() => layout.hide('log', true)} />
            <FullButton layout={layout} pane="log" name="log" />
          </>
        }
      />
      <div className="term-scroll" id={panel} role="tabpanel" tabIndex={0}>
        <AgentFeedList rows={rows} empty={open === 'orders' ? 'No trades yet.' : feed.empty} onMarket={onMarket} />
      </div>
    </section>
  )
}

/** One tab at a time under the chart. Minimized, only the row of tabs is left, and a click on one opens it again. */
function Below({ tabs, scan, markets, rule, shown, onMarket, skipped, feed, layout }: Props & { layout: AppLayoutControls }) {
  const [picked, setPicked] = useState<string | null>(null)
  const panel = useId()
  const note = useMarketNote()
  const away = layout.hidden.includes('below')
  const all: (Tab & { body: ReactNode })[] = [
    ...tabs,
    { id: 'log', label: 'Log', phone: true, body: <AgentFeedList rows={feed.rows} empty={feed.empty} onMarket={onMarket} /> },
    { id: 'note', label: note ? noteLabel(note) : 'AI note', body: <MarketNote note={note} /> },
    { id: 'markets', label: 'Markets', body: <MarketTable scan={scan} markets={markets} opensAt={rule.enterAprPct} shown={shown} onMarket={onMarket} skipped={skipped} /> },
    { id: 'guide', label: 'Guide', body: <ReadingGuide /> },
  ]
  // With no agent there is nothing of its own to show first, so the markets come first.
  const open = all.find((t) => t.id === picked) ?? tabs[0] ?? all.find((t) => t.id === 'markets')!
  return (
    <section className="term-below" aria-label="Details" data-pane="below">
      <PaneEdge layout={layout} pane="below" name="details" />
      <TabRow
        label="Details"
        tabs={all}
        open={open.id}
        onOpen={(id) => {
          setPicked(id)
          if (away) layout.hide('below', false)
        }}
        panel={panel}
        end={
          <>
            {layout.full !== 'below' && (
              <PaneButton icon={away ? 'restore' : 'minimize'} label={away ? 'Open the details again' : 'Minimize the details'} onClick={() => layout.hide('below', !away)} />
            )}
            <FullButton layout={layout} pane="below" name="details" />
          </>
        }
      />
      <div className="term-scroll" id={panel} role="tabpanel" tabIndex={0}>
        {open.body}
      </div>
    </section>
  )
}

/** Plain words for what is on screen. */
function ReadingGuide() {
  const words: [string, string][] = [
    ['Funding', 'Every hour on Lighter, one side of a market pays the other. When longs pay, shorts collect, and the other way round.'],
    ['% a year', 'That hourly payment kept up for a year, as a share of the position. It changes every hour, so it is a speed, not a promise.'],
    ['Opens, Closes', 'Your two levels on the Funding chart. The agent opens on the side that collects once its pay reaches the first, and closes under the second.'],
    ['S and B', 'Where the agent sold and bought: a short opens with a sell and closes with a buy.'],
    ['AI note', 'Written every 15 minutes about all markets. It only explains: your rule decides every trade.'],
    ['Which market', 'The agent takes the best paying of its markets past your level, one position at a time. Clicking a market only shows its chart.'],
    ['Risk', 'Perps can be liquidated and you can lose your margin. Nothing here is investment advice.'],
  ]
  return (
    <dl className="term-guide">
      {words.map(([name, text]) => (
        <div key={name}>
          <dt>{name}</dt>
          <dd>{text}</dd>
        </div>
      ))}
    </dl>
  )
}

/** The agent's panel: a column on wide screens, a sheet from the bottom on phones. */
function Side({ label, open, onClose, children }: { label: string; open: boolean; onClose: () => void; children: ReactNode }) {
  const box = useRef<HTMLElement>(null)
  useEffect(() => {
    if (!open) return
    const before = document.activeElement as HTMLElement | null
    box.current?.focus()
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !document.querySelector('dialog[open]') && onClose()
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      before?.focus()
    }
    // `onClose` is a new function each render; only opening and closing matter here.
  }, [open])
  return (
    <>
      {open && <div className="term-shade" onClick={onClose} aria-hidden />}
      <aside className={`term-side ${open ? 'is-open' : ''}`} aria-label={label} ref={box} tabIndex={-1} data-pane="side">
        <p className="term-side-head">
          {label}
          <button type="button" className="term-link" onClick={onClose}>
            Close
          </button>
        </p>
        {children}
      </aside>
    </>
  )
}
