import { useState } from 'react'
import { TOKEN_ADDRESS, TOKEN_LIVE, TOKEN_TICKER, shortAddress } from '@/data/stockpit-token'

// The $STOCKPIT contract on the site. Both pieces render nothing until TOKEN_LIVE (data/stockpit-token.ts).

function useCopy(text: string) {
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1500)
    } catch {
      setCopied(false)
    }
  }
  return { copied, copy }
}

// Hero line: "$STOCKPIT CA 0x1234…abcd". One click copies the full address; "$STOCKPIT page" opens /token.
export function HeroCa() {
  const { copied, copy } = useCopy(TOKEN_ADDRESS)
  if (!TOKEN_LIVE) return null
  return (
    <div className="hero-ca">
      <button type="button" className="hero-ca-copy" onClick={copy} aria-label={`Copy the $${TOKEN_TICKER} contract address ${TOKEN_ADDRESS}`}>
        <strong>${TOKEN_TICKER}</strong> <span className="text-muted">CA</span> {shortAddress(TOKEN_ADDRESS)}{' '}
        <span aria-live="polite" className="text-muted">{copied ? 'Copied' : 'Copy'}</span>
      </button>
      <a className="setup-link" href="/token">${TOKEN_TICKER} page</a>
    </div>
  )
}

// The full address with a Copy button.
export function CaBox() {
  const { copied, copy } = useCopy(TOKEN_ADDRESS)
  if (!TOKEN_LIVE) return null
  return (
    <div className="ca-box">
      <code>{TOKEN_ADDRESS}</code>
      <button type="button" className="connect-copy ca-box-copy" onClick={copy} aria-live="polite">
        {copied ? 'Copied' : 'Copy'}
      </button>
    </div>
  )
}
