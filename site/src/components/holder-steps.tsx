import { holderTiers } from '@/data/holder-tiers'

/** What each amount of $STOCKPIT adds, on /token and /roadmap: what works now, then what is planned. */
export function HolderSteps() {
  return (
    <dl className="holder-steps">
      {holderTiers.map((t) => (
        <div key={t.tokens}>
          <dt className="accent-text">{t.short}</dt>
          <dd>
            {t.live.length > 0 && <p className="is-live">{t.live.join(', ')}, live now</p>}
            <p>Planned: {t.planned.join(', ')}</p>
          </dd>
        </div>
      ))}
    </dl>
  )
}
