import { TOKEN_ADDRESS } from '@/data/stockpit-token'
import { encBalanceOf, ROBINHOOD_CHAIN } from '@/lib/lighter-chain'

const UNIT = 10n ** 18n // decimals() answered 18 on 21 Dec 2026
const TIMEOUT_MS = 5000

/** Whole $STOCKPIT a wallet holds now, read from Robinhood Chain. A read only: no gas, no signature. Throws without an answer. */
export async function readTokenBalance(wallet: string): Promise<number> {
  const r = await fetch(ROBINHOOD_CHAIN.rpc, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_call', params: [{ to: TOKEN_ADDRESS, data: encBalanceOf(wallet) }, 'latest'] }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  })
  const { result } = (await r.json()) as { result?: string }
  if (!result || !/^0x[0-9a-f]{64}$/i.test(result)) throw new Error('Robinhood Chain gave no balance.')
  return Number(BigInt(result) / UNIT)
}
