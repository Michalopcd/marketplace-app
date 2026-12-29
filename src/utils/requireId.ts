/** Throws unless `value` can be a Firestore document id of this app. */
export function requireId(value: string, field: string): void {
  if (!/^[a-zA-Z0-9_-]+$/.test(value)) {
    throw new Error(
      `Nieprawidłowy identyfikator: ${field}.`,
    )
  }
}
