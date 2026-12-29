/**
 * The environment of every Vitest run (Issue #84). Vitest loads `.env.local` as well, so
 * without this the tests would see the configuration of a real Firebase project. These
 * values rank above every .env file and above the shell's variables.
 *
 * No configuration at all, not even the emulators': code that reaches Firebase without a
 * mock gets an error instead of a connection. The integration tests in tests/ connect to
 * the emulators themselves.
 */
export const TEST_ENV = {
  VITE_USE_AUTH_EMULATOR: '',
  VITE_FIREBASE_TARGET: '',
  VITE_FIREBASE_API_KEY: '',
  VITE_FIREBASE_AUTH_DOMAIN: '',
  VITE_FIREBASE_PROJECT_ID: '',
  VITE_FIREBASE_STORAGE_BUCKET: '',
  VITE_FIREBASE_MESSAGING_SENDER_ID: '',
  VITE_FIREBASE_APP_ID: '',
  VITE_EMULATOR_PROJECT_ID: '',
  VITE_AUTH_EMULATOR_URL: '',
  VITE_FIRESTORE_EMULATOR_URL: '',
  VITE_STORAGE_EMULATOR_URL: '',
}
