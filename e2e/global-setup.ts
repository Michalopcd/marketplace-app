import { assertSafeEmulator } from './emulator'

/**
 * Runs once, before the whole E2E run (Issue #26): checks that the emulator is
 * local and serves the demo project. It deletes nothing: the emulator may be
 * shared with another run, so each test removes only its own account in the
 * fixtures (`e2e/fixtures/auth.ts`). Unique e-mails make leftovers harmless.
 */
export default async function globalSetup(): Promise<void> {
  assertSafeEmulator()
}
