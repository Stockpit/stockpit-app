// Every time and date on the site is shown in New York time, the US stock market's clock (owner, 4 Dec 2026), in US
// style: 12-hour with AM/PM, month before day. Times carry the zone (EST or EDT) so nobody reads them as their own.

export const US_TIME_ZONE = 'America/New_York'

const format = (options: Intl.DateTimeFormatOptions) => {
  const f = new Intl.DateTimeFormat('en-US', { ...options, timeZone: US_TIME_ZONE })
  return (at: Date | number) => f.format(at)
}

/** Read times, to the second: "1:10:31 PM EST". */
export const clock = format({ hour: 'numeric', minute: '2-digit', second: '2-digit', timeZoneName: 'short' })

/** "1:10 PM EST". */
export const hourMinute = format({ hour: 'numeric', minute: '2-digit', timeZoneName: 'short' })

/** "Dec 4, 2026". */
export const dayDate = format({ month: 'short', day: 'numeric', year: 'numeric' })

/** Days of one year in a list: "Dec 4". */
export const monthDay = format({ month: 'short', day: 'numeric' })

/** Receipts and trades: "Dec 4, 1:10 PM EST". */
export const dayTime = format({ month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' })

/** Chart axes, where the zone is said beside the chart: "Dec 14, 3 PM". */
export const dayHour = format({ month: 'short', day: 'numeric', hour: 'numeric' })
