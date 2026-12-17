import { isChristmas } from '@/lib/christmas'

// The Stockpit logo (an S with candle steps) next to the wordmark. At Christmas the S wears a hat: the logo file stays
// as it is, and the app's 46px bar draws the S a little smaller to leave room above it.
export function BrandMark({ size = 'md' }: { size?: 'sm' | 'md' }) {
  const hat = isChristmas()
  const smallBox = hat ? 'h-7 w-7' : 'h-8 w-8'
  const box = size === 'md' ? 'h-10 w-10' : smallBox
  const word = size === 'md' ? 'text-[21px]' : 'text-[18px]'
  const hatRoom = hat ? `has-hat is-${size}` : ''
  return (
    <span className={`flex items-center gap-2.5 ${hatRoom}`}>
      <img src="/media/logo.webp" alt="" width={512} height={512} className={box} />
      {hat && <img src="/media/santa-hat.webp" alt="" width={160} height={129} className="santa-hat" />}
      <span className={`${word} font-black leading-none tracking-[0.04em]`}>STOCKPIT</span>
    </span>
  )
}
