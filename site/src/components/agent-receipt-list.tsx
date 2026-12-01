import type { Receipt } from '@/lib/agent-run'

// Receipts as paper slips: when, what, why, Lighter's answer per transaction, and the position read afterwards.
export function AgentReceiptList({ receipts, title = 'Receipts' }: { receipts: Receipt[]; title?: string }) {
  if (receipts.length === 0) return null
  return (
    <div className="agent-receipts">
      <h3 className="setup-legend">{title}</h3>
      <ol>
        {receipts.map((r) => (
          <li key={r.at} className="agent-receipt">
            <p className="agent-receipt-head">
              <time className="num" dateTime={new Date(r.at).toISOString()}>
                {new Date(r.at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
              </time>{' '}
              {r.action}
            </p>
            <p className="setup-small">{r.reason}</p>
            {r.sent.length > 0 && (
              <ul>
                {r.sent.map((s, i) => (
                  <li key={i} className={s.code === 200 ? 'is-ok' : s.code === 0 ? 'is-unknown' : 'is-refused'}>
                    {s.what}: {s.code === 200 ? 'accepted by Lighter' : s.code === 0 ? s.message : `refused, ${s.code}${s.message ? ` ${s.message}` : ''}`}
                    {s.txHash && <span className="num"> · tx {s.txHash.slice(0, 10)}…</span>}
                  </li>
                ))}
              </ul>
            )}
            {r.after && <p className="setup-small">After: {r.after}.</p>}
          </li>
        ))}
      </ol>
    </div>
  )
}
