import { assertSafeEmulator, EMULATOR_URL, FIRESTORE_EMULATOR_URL, STORAGE_EMULATOR_URL } from './emulator'

/** The emulators start one after another: Storage about 1 s after Auth, the one Playwright waits for (Issue #83). */
const START_LIMIT_MS = 30_000

/** Any HTTP response means the emulator is running; Storage returns 501 on its root. */
async function waitUntilReachable(url: string): Promise<void> {
  const deadline = Date.now() + START_LIMIT_MS
  for (;;) {
    try {
      await fetch(url)
      return
    } catch (error) {
      if (Date.now() >= deadline) throw error
      await new Promise((resolve) => setTimeout(resolve, 100))
    }
  }
}

/**
 * Runs once, before the whole E2E run (Issues #26, #33): checks that the emulators
 * are local and serve the demo project. It deletes nothing: the emulator may be
 * shared with another run, so each test removes only its own data in the fixtures.
 * Unique e-mails and document ids make leftovers harmless.
 */
export default async function globalSetup(): Promise<void> {
  assertSafeEmulator()

  const emulators = [
    { name: 'Auth', url: EMULATOR_URL },
    { name: 'Firestore', url: FIRESTORE_EMULATOR_URL },
    { name: 'Storage', url: STORAGE_EMULATOR_URL },
  ]
  for (const { name, url } of emulators) {
    try {
      await waitUntilReachable(url)
    } catch (error) {
      throw new Error(
        `${name} Emulator at ${url} is not reachable. ` +
          `Start it with: npm run emulators\n` +
          `Cause: ${error instanceof Error ? error.message : String(error)}`,
      )
    }
  }
}
