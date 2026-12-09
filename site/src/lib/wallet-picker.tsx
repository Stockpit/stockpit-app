import '@rainbow-me/rainbowkit/styles.css'
import { connectorsForWallets, lightTheme, RainbowKitProvider, useConnectModal, type Chain } from '@rainbow-me/rainbowkit'
import {
  coinbaseWallet,
  metaMaskWallet,
  okxWallet,
  phantomWallet,
  rabbyWallet,
  rainbowWallet,
  walletConnectWallet,
} from '@rainbow-me/rainbowkit/wallets'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { createConfig, http, useAccount, useDisconnect, WagmiProvider } from 'wagmi'
import { adopt, PICKER_PREFIX, setPickerDisconnect, type Eip1193 } from '@/lib/browser-wallet'
import { ROBINHOOD_CHAIN } from '@/lib/lighter-chain'

// The wallet picker, like OffRouter's: RainbowKit's Connect modal with the wallets already in this browser under
// "Installed" (EIP-6963) and the common ones under "Popular", phone wallets through WalletConnect's QR code. Loaded
// only when someone presses Connect (or comes back after connecting this way), because it is large.
// It does not replace browser-wallet.ts: once a wallet connects here, its EIP-1193 provider is handed to adopt(), and
// every signature in the app still goes through walletRequest().

const robinhood = {
  id: ROBINHOOD_CHAIN.id,
  name: ROBINHOOD_CHAIN.name,
  nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 },
  rpcUrls: { default: { http: [ROBINHOOD_CHAIN.rpc] } },
  blockExplorers: { default: { name: 'Blockscout', url: ROBINHOOD_CHAIN.explorer } },
} as const satisfies Chain

// Lighter registers keys and locks from a plain ECDSA signature by the account's own address, so a smart wallet
// (Coinbase Smart Wallet, Safe) cannot sign them. Coinbase is asked for its classic wallet only; Safe is not offered.
coinbaseWallet.preference = 'eoaOnly'

function makeConfig(projectId: string) {
  const connectors = connectorsForWallets(
    [{ groupName: 'Popular', wallets: [metaMaskWallet, rabbyWallet, coinbaseWallet, okxWallet, phantomWallet, rainbowWallet, walletConnectWallet] }],
    { appName: 'Stockpit', projectId, appUrl: 'https://stockpit.pro', appIcon: 'https://stockpit.pro/media/favicon.png' },
  )
  return createConfig({ connectors, chains: [robinhood], transports: { [robinhood.id]: http(ROBINHOOD_CHAIN.rpc) }, ssr: false })
}

let openModal: (() => void) | undefined
const waiting: (() => void)[] = []

/** Hands the connected wallet to browser-wallet.ts and keeps the modal's opener where open() can reach it. */
function Bridge() {
  const { openConnectModal } = useConnectModal()
  const { status, connector } = useAccount()
  const { disconnect } = useDisconnect()

  useEffect(() => {
    openModal = openConnectModal
    if (openConnectModal) waiting.splice(0).forEach((f) => f())
  }, [openConnectModal])

  useEffect(() => setPickerDisconnect(() => disconnect()), [disconnect])

  useEffect(() => {
    if (status !== 'connected' || !connector) return
    let alive = true
    void connector.getProvider().then((provider) => {
      if (!alive || !provider) return
      void adopt({
        info: { uuid: `${PICKER_PREFIX}${connector.uid}`, name: connector.name, icon: connector.icon ?? '', rdns: `${PICKER_PREFIX}${connector.id}` },
        provider: provider as Eip1193,
      })
    })
    return () => {
      alive = false
    }
  }, [status, connector])

  return null
}

let mounted: Promise<void> | null = null

/** Mounts the picker once, outside the app's own tree; wagmi reconnects a wallet picked here on an earlier visit. */
export function mount(projectId: string): Promise<void> {
  mounted ??= new Promise((resolve) => {
    const el = document.createElement('div')
    el.id = 'wallet-picker'
    document.body.appendChild(el)
    const config = makeConfig(projectId)
    const queryClient = new QueryClient()
    createRoot(el).render(
      <WagmiProvider config={config}>
        <QueryClientProvider client={queryClient}>
          <RainbowKitProvider
            initialChain={robinhood}
            modalSize="compact"
            theme={lightTheme({ accentColor: '#0d0c0a', accentColorForeground: '#ffffff', borderRadius: 'small', fontStack: 'system' })}
          >
            <Bridge />
          </RainbowKitProvider>
        </QueryClientProvider>
      </WagmiProvider>,
    )
    resolve()
  })
  return mounted
}

/** Opens the Connect modal, mounting the picker first if needed. */
export async function open(projectId: string) {
  await mount(projectId)
  if (!openModal) await new Promise<void>((r) => waiting.push(r))
  openModal?.()
}
