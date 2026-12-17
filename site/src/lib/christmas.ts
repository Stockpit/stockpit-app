import { monthDay } from '@/lib/us-time'

/** The Christmas look (a hat on the logo, snow in the hero) runs Dec 15 to Jan 1, New York time, and then takes itself
    down (owner, 17 Dec 2026). */
export function isChristmas(at: Date | number = Date.now()) {
  const [month, day] = monthDay(at).split(' ')
  return (month === 'Dec' && Number(day) >= 15) || (month === 'Jan' && day === '1')
}
