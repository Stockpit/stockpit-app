import { useSyncExternalStore } from 'react'
import { ROBINHOOD_CHAIN } from '@/lib/lighter-chain'

// The user's own browser wallet, found with EIP-6963 (each installed wallet announces itself by name: MetaMask, Rabby,
// Coinbase...) and window.ethereum as a fallback. Stockpit never sees the wallet key: it asks the wallet for the
// address and asks the user to approve every transaction and signature there.

export type Eip1193 = {
  request(args: { method: string; params?: unknown[] }): Promise<unknown>
  on?(event: string, fn: (v: unknown) => void): void
  removeListener?(event: string, fn: (v: unknown) => void): void
}
export type WalletInfo = { uuid: string; name: string; icon: string; rdns: string }
export type FoundWallet = { info: WalletInfo; provider: Eip1193 }
type State = { wallets: FoundWallet[]; current?: FoundWallet; address?: string; chainId?: number; connecting: boolean; error?: string }

let state: State = { wallets: [], connecting: false }
const subs = new Set<() => void>()
const set = (patch: Partial<State>) => {
  state = { ...state, ...patch }
  subs.forEach((f) => f())
}

const LAST = 'stockpit.wallet'
const remember = (rdns?: string) => {
  try {
    if (rdns) localStorage.setItem(LAST, rdns)
    else localStorage.removeItem(LAST)
  } catch {
    /* private window: just do not remember */
  }
}
const lastRdns = () => {
  try {
    return localStorage.getItem(LAST)
  } catch {
    return null
  }
}

// The Connect modal (src/lib/wallet-picker.tsx: RainbowKit, phone wallets through WalletConnect) needs a WalletConnect
// project id. It is public by design (every page that opens the modal sends it), and Reown only answers it for the
// origins on the project's allowlist: stockpit.pro, www.stockpit.pro and the local dev server. VITE_WALLETCONNECT_PROJECT_ID
// overrides it; an empty override keeps the plain buttons below, one per wallet this browser announces.
const STOCKPIT_WALLETCONNECT_PROJECT_ID = '90a3ab838a6f73f1ec115d5ff7761179'
const WALLETCONNECT_PROJECT_ID = (import.meta.env.VITE_WALLETCONNECT_PROJECT_ID as string | undefined) ?? STOCKPIT_WALLETCONNECT_PROJECT_ID
export const pickerReady = Boolean(WALLETCONNECT_PROJECT_ID)
/** rdns of wallets connected through the picker, so a reload knows to bring the picker back to reconnect them. */
export const PICKER_PREFIX = 'picker:'
let pickerDisconnect: (() => void) | null = null
export const setPickerDisconnect = (f: () => void) => {
  pickerDisconnect = f
}

/** Opens the Connect modal (loads it the first time). */
export async function openWalletPicker() {
  if (!WALLETCONNECT_PROJECT_ID) throw new Error('The wallet picker is not set up.')
  set({ error: undefined })
  try {
    await (await import('@/lib/wallet-picker')).open(WALLETCONNECT_PROJECT_ID)
  } catch (e) {
    set({ error: walletError(e) })
  }
}

/** A wallet the picker connected: from here on it is used like any other through walletRequest(). */
export const adopt = (w: FoundWallet) => attach(w, false)

let started = false
function start() {
  if (started || typeof window === 'undefined') return
  started = true
  if (WALLETCONNECT_PROJECT_ID && lastRdns()?.startsWith(PICKER_PREFIX)) {
    const id = WALLETCONNECT_PROJECT_ID
    void import('@/lib/wallet-picker').then((m) => m.mount(id)).catch(() => remember(undefined))
  }
  window.addEventListener('eip6963:announceProvider', (e) => {
    const { info, provider } = (e as CustomEvent<FoundWallet>).detail
    if (state.wallets.some((w) => w.info.uuid === info.uuid)) return
    set({ wallets: [...state.wallets, { info, provider }] })
    if (!state.current && info.rdns === lastRdns()) void attach({ info, provider }, false)
  })
  window.dispatchEvent(new Event('eip6963:requestProvider'))
  // Old wallets that do not announce themselves.
  setTimeout(() => {
    const eth = (window as { ethereum?: Eip1193 }).ethereum
    if (!state.wallets.length && eth) {
      const f = { info: { uuid: 'injected', name: 'Browser wallet', icon: '', rdns: 'injected' }, provider: eth }
      set({ wallets: [f] })
      if (lastRdns() === 'injected') void attach(f, false)
    }
  }, 400)
}

const onAccounts = (a: unknown) => {
  const list = a as string[]
  if (!list.length) disconnect()
  else set({ address: list[0] })
}
const onChain = (id: unknown) => set({ chainId: Number(id) })

async function attach(w: FoundWallet, ask: boolean) {
  set({ connecting: ask, error: undefined })
  try {
    const accounts = (await w.provider.request({ method: ask ? 'eth_requestAccounts' : 'eth_accounts' })) as string[]
    if (!accounts.length) return set({ connecting: false })
    const chainId = Number(await w.provider.request({ method: 'eth_chainId' }))
    state.current?.provider.removeListener?.('accountsChanged', onAccounts)
    state.current?.provider.removeListener?.('chainChanged', onChain)
    w.provider.on?.('accountsChanged', onAccounts)
    w.provider.on?.('chainChanged', onChain)
    remember(w.info.rdns)
    set({ current: w, address: accounts[0], chainId, connecting: false })
  } catch (e) {
    set({ connecting: false, error: walletError(e) })
  }
}

export const connect = (w: FoundWallet) => attach(w, true)

export function disconnect() {
  state.current?.provider.removeListener?.('accountsChanged', onAccounts)
  state.current?.provider.removeListener?.('chainChanged', onChain)
  if (state.current?.info.rdns.startsWith(PICKER_PREFIX)) pickerDisconnect?.()
  remember(undefined)
  set({ current: undefined, address: undefined, chainId: undefined })
}

/** Plain words for wallet errors. 4001 is the wallet's own "user rejected". */
export function walletError(e: unknown): string {
  const code = (e as { code?: number }).code
  if (code === 4001) return 'You said no in your wallet.'
  return (e as Error)?.message ?? String(e)
}

/** Raw JSON-RPC call through the connected wallet. */
export function walletRequest<T = unknown>(method: string, params: unknown[] = []): Promise<T> {
  const p = state.current?.provider
  if (!p) return Promise.reject(new Error('Connect a wallet first.'))
  return p.request({ method, params }) as Promise<T>
}

/** Move the wallet to Robinhood Chain, adding the network first if the wallet does not know it. */
export async function switchToRobinhood() {
  try {
    await walletRequest('wallet_switchEthereumChain', [{ chainId: ROBINHOOD_CHAIN.hex }])
  } catch (e) {
    if ((e as { code?: number }).code !== 4902) throw e
    await walletRequest('wallet_addEthereumChain', [
      {
        chainId: ROBINHOOD_CHAIN.hex,
        chainName: ROBINHOOD_CHAIN.name,
        nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 },
        rpcUrls: [ROBINHOOD_CHAIN.rpc],
        blockExplorerUrls: [ROBINHOOD_CHAIN.explorer],
      },
    ])
  }
}

/** Poll for a mined receipt; throws after ~3 minutes so the page never hangs silently. */
export async function waitForReceipt(hash: string): Promise<{ status: string }> {
  for (let i = 0; i < 90; i++) {
    const rc = await walletRequest<{ status: string } | null>('eth_getTransactionReceipt', [hash])
    if (rc) return rc
    await new Promise((r) => setTimeout(r, 2000))
  }
  throw new Error('No receipt after 3 minutes. Check the transaction in your wallet.')
}

export function useWallet() {
  start()
  const s = useSyncExternalStore(
    (f) => (subs.add(f), () => subs.delete(f)),
    () => state,
    () => state,
  )
  return { ...s, onRobinhood: s.chainId === ROBINHOOD_CHAIN.id }
}
