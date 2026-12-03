import { SidePanel } from '@/components/side-panel'
import type { LighterAccount } from '@/data/lighter-account'
import { DepositForm } from '@/sections/deposit-form'

type Props = {
  open: boolean
  onClose: () => void
  address?: string
  account: LighterAccount | null | undefined
  onAccount: (a: LighterAccount | null) => void
}

/** The deposit form in a side panel, opened from every Add USDG on /app. */
export function AddFundsPanel({ open, onClose, address, account, onAccount }: Props) {
  return (
    <SidePanel open={open} title={account && account.collateral > 0 ? 'Add USDG' : 'Deposit USDG'} onClose={onClose}>
      <p className="setup-why">Your USDG sits in your own Lighter account. Stockpit cannot withdraw it.</p>
      <DepositForm address={address} account={account} onAccount={onAccount} />
    </SidePanel>
  )
}
