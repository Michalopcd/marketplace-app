/** Whether `value` can be a Firestore document id of this app. */
export function isValidId(value: string): boolean {
  return /^[a-zA-Z0-9_-]+$/.test(value)
}

/** Throws unless `value` can be a Firestore document id of this app. */
export function requireId(value: string, field: string): void {
  if (!isValidId(value)) {
    throw new Error(
      `Nieprawidłowy identyfikator: ${field}.`,
    )
  }
}
