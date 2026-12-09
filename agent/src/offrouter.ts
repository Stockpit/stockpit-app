import { NOTE_MODEL, type AskModel } from './market-note.ts'

// The market note's model on OffRouter (https://docs.offrouter.org): one chat completion per note, paid from a prepaid
// key (OFFROUTER_KEY, a Worker secret) that can never spend more than it holds. The model runs in a GPU enclave. Each
// answer carries a receipt id; anyone can fetch the signed receipt with no key (hashes and times, never content).

export const OFFROUTER_CHAT_URL = 'https://offrouter.org/v1/chat/completions'
/** A receipt id as OffRouter sends it, so nothing else is stored or linked. */
const RECEIPT_ID = /^[A-Za-z0-9_-]{1,128}$/

/** Asks OffRouter for the note: a short answer, the dollars charged and the receipt id, from the response headers. */
export const askOffRouter =
  (key: string, send: typeof fetch = fetch): AskModel =>
  async (messages) => {
    const r = await send(OFFROUTER_CHAT_URL, {
      method: 'POST',
      headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
      body: JSON.stringify({ model: NOTE_MODEL, max_tokens: 200, messages }),
    })
    if (!r.ok) throw new Error(`OffRouter: HTTP ${r.status} ${(await r.text()).slice(0, 200)}`)
    const body = (await r.json()) as { choices?: { message?: { content?: string | null } }[] }
    const charged = r.headers.get('x-offrouter-charge-usd')
    const usd = charged === null ? NaN : Number(charged)
    const receipt = r.headers.get('x-offrouter-receipt')
    return {
      text: body.choices?.[0]?.message?.content ?? null,
      usd: Number.isFinite(usd) && usd >= 0 ? usd : null,
      receipt: receipt && RECEIPT_ID.test(receipt) ? receipt : null,
    }
  }

/** Without a key the model is not asked: code writes every note and nothing is spent. */
export const noModel: AskModel = async () => ({ text: null, usd: 0, receipt: null })
