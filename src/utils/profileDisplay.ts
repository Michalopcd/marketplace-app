/** Display helpers for profiles (Issue #57). */

/** First letter of the name, shown when there is no photo. */
export function initialOf(name: string): string {
  return name.trim().charAt(0).toLocaleUpperCase('pl-PL') || '?'
}

/** "grudnia 2026": the month in the genitive, as Polish needs after "od". */
export function memberSince(iso: string): string {
  const date = new Date(iso)
  // A broken date must not crash the profile: the caller hides an empty text.
  if (Number.isNaN(date.getTime())) return ''
  const parts = new Intl.DateTimeFormat('pl-PL', { day: 'numeric', month: 'long', year: 'numeric' }).formatToParts(date)
  const month = parts.find((part) => part.type === 'month')?.value ?? ''
  const year = parts.find((part) => part.type === 'year')?.value ?? ''
  return `${month} ${year}`.trim()
}
