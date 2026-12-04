// Calendar dates for the Reports receipt / XLSX export.
//
// The Reports page sends the chosen period two ways: `start`/`end` as ISO
// instants (the browser's local start/end of day — right for timestamp
// columns like time_entries.clock_in) and `from`/`to` as the plain dates the
// person picked (YYYY-MM-DD — right for date columns and for the printed
// "Pay Period"). Formatting or slicing the ISO end on the server (UTC) turned
// 11/27 23:59 in the US into 11/28, so the receipt showed the wrong last day
// and pulled in the next day's expenses, mileage and manual pay.

const YMD = /^\d{4}-\d{2}-\d{2}$/

export function plainDate(v: string | null | undefined): string | null {
  return v && YMD.test(v) ? v : null
}

/** The calendar date to filter date columns by: the picked date when known. */
export function dateKey(picked: string | null, instant: Date | null): string | null {
  if (picked) return picked
  return instant ? instant.toISOString().slice(0, 10) : null
}

/** MM/DD/YY from YYYY-MM-DD, without any time-zone shift. */
export function formatYmd(ymd: string): string {
  const [y, m, d] = ymd.split('-')
  return `${m}/${d}/${y.slice(2)}`
}
