/// <reference types="vite/client" />

// Typed Vite env variables (Issues #22, #33). Values live in .env files; see .env.example.
interface ImportMetaEnv {
  readonly VITE_FIREBASE_TARGET?: string
  readonly VITE_FIREBASE_API_KEY?: string
  readonly VITE_FIREBASE_AUTH_DOMAIN?: string
  readonly VITE_FIREBASE_PROJECT_ID?: string
  readonly VITE_FIREBASE_STORAGE_BUCKET?: string
  readonly VITE_FIREBASE_MESSAGING_SENDER_ID?: string
  readonly VITE_FIREBASE_APP_ID?: string
  readonly VITE_USE_AUTH_EMULATOR?: string
  readonly VITE_AUTH_EMULATOR_URL?: string
  readonly VITE_FIRESTORE_EMULATOR_URL?: string
  readonly VITE_STORAGE_EMULATOR_URL?: string
  readonly VITE_EMULATOR_PROJECT_ID?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
