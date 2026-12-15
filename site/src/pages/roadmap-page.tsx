import { MotionConfig } from 'motion/react'
import { useEffect, useState } from 'react'
import { CustomCursor } from '@/components/custom-cursor'
import { SectionLabel } from '@/components/section-label'
import { SplitTextReveal } from '@/components/split-text-reveal'
import { readMergedPulls, type MergedPulls } from '@/data/merged-pulls'
import { groupByDay, holderTiers, plannedStages, pullUrl, REPO_URL, shippedWork } from '@/data/roadmap-plan'
import { clock, dayTime } from '@/lib/us-time'
import { SiteFooter } from '@/sections/site-footer'
import { SiteHeader } from '@/sections/site-header'

// /roadmap: one line of time. Plans on top, furthest first, then today, then what shipped, each line with its pull
// request on GitHub. The numbers beside it are GitHub's, read when the page opens.

function MergeCount() {
  const [read, setRead] = useState<MergedPulls | 'failed' | null>(null)
  useEffect(() => {
    const ctl = new AbortController()
    readMergedPulls(ctl.signal).then(setRead, () => !ctl.signal.aborted && setRead('failed'))
    return () => ctl.abort()
  }, [])

  const pulls = read === 'failed' ? null : read
  const waiting = read === 'failed' ? 'no data yet' : '…'
  return (
    <div className="roadmap-count">
      <dl className="num">
        <div>
          <dt>Changes merged</dt>
          <dd>{pulls?.total ?? waiting}</dd>
        </div>
        <div>
          <dt>In the last 7 days</dt>
          <dd>{pulls?.week ?? waiting}</dd>
        </div>
        <div>
          <dt>Last one</dt>
          <dd>{pulls ? dayTime(pulls.lastAt) : waiting}</dd>
        </div>
      </dl>
      <p>
        {read === 'failed' && 'GitHub did not answer. '}
        {pulls && `Read ${clock(pulls.readAt)}. `}
        <a href={`${REPO_URL}/pulls?q=is%3Apr+is%3Amerged`} target="_blank" rel="noopener noreferrer">
          See them all on GitHub
        </a>
      </p>
    </div>
  )
}

const shippedDays = groupByDay(shippedWork)

export function RoadmapPage() {
  return (
    <MotionConfig reducedMotion="user">
      <CustomCursor />
      <SiteHeader home={false} />
      <main className="wrap app-main roadmap">
        <div className="roadmap-columns">
          <div className="roadmap-side">
            <SectionLabel>Roadmap</SectionLabel>
            <h1 className="display" aria-label="Built in the open.">
              <SplitTextReveal text="Built" onMount />
              <SplitTextReveal text="in the open." onMount className="is-serif" unitClassName="accent-text" delay={0.18} />
            </h1>
            <p className="lead">Plans on top, then today, then what shipped. Every shipped line links its change on GitHub.</p>
            <MergeCount />
          </div>

          <div className="roadmap-line">
            {plannedStages.map((s) => (
              <section key={s.name} className="roadmap-stage">
                <p>{s.when}</p>
                <div>
                  <h2>{s.name}</h2>
                  <ul>
                    {s.items.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                </div>
              </section>
            ))}

            <h2 className="roadmap-today">Today</h2>

            {shippedDays.map(({ day, work }) => (
              <section key={day} className="roadmap-stage is-shipped">
                <h3 className="num">{day}</h3>
                <ul>
                  {work.map((w) => (
                    <li key={w.pull}>
                      {w.text}{' '}
                      <a className="num" href={pullUrl(w.pull)} target="_blank" rel="noopener noreferrer">
                        #{w.pull}
                        <span className="sr-only"> on GitHub</span>
                      </a>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
            <a className="roadmap-changelog" href={`${REPO_URL}/blob/main/CHANGELOG.md`} target="_blank" rel="noopener noreferrer">
              The full changelog on GitHub
            </a>
          </div>
        </div>

        <section className="roadmap-holders" aria-labelledby="roadmap-holders">
          <div>
            <h2 id="roadmap-holders">What holding $STOCKPIT adds</h2>
            <p>Planned this quarter, not live yet. Tokens stay in your wallet, and you never need them to stop the agent or withdraw.</p>
          </div>
          <dl>
            {holderTiers.map((t) => (
              <div key={t.amount}>
                <dt className="accent-text">{t.amount}</dt>
                <dd>{t.adds}</dd>
              </div>
            ))}
          </dl>
        </section>
        <p className="roadmap-risk">
          Every safety tool stays free. Plans can change, and this page changes with them. You can still lose money, and a fast market can jump past a stop.
        </p>
      </main>
      <SiteFooter home={false} />
    </MotionConfig>
  )
}
