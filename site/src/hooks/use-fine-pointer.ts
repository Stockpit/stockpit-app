import { useSyncExternalStore } from 'react'

const QUERY = '(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)'

// True on mouse or trackpad devices that allow motion. Cursor effects only run there.
export function useFinePointer() {
  return useSyncExternalStore(
    (onChange) => {
      const media = window.matchMedia(QUERY)
      media.addEventListener('change', onChange)
      return () => media.removeEventListener('change', onChange)
    },
    () => window.matchMedia(QUERY).matches,
    () => false,
  )
}
