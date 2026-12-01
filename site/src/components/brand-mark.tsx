// The Stockpit logo (an S with candle steps) next to the wordmark.
export function BrandMark({ size = 'md' }: { size?: 'sm' | 'md' }) {
  const box = size === 'md' ? 'h-10 w-10' : 'h-8 w-8'
  const word = size === 'md' ? 'text-[21px]' : 'text-[18px]'
  return (
    <span className="flex items-center gap-2.5">
      <img src="/media/logo.webp" alt="" width={512} height={512} className={box} />
      <span className={`${word} font-black leading-none tracking-[0.04em]`}>STOCKPIT</span>
    </span>
  )
}
