// Checks of the production configuration (Issue #84). Pure: no files, network or Firebase.
// Messages name variables but never print their values.
import { parseEnv } from 'node:util'
import { assertProductionBucket, toProductionRules } from './productionRules.mjs'

const REQUIRED = [
  'VITE_FIREBASE_TARGET',
  'VITE_FIREBASE_API_KEY',
  'VITE_FIREBASE_AUTH_DOMAIN',
  'VITE_FIREBASE_PROJECT_ID',
  'VITE_FIREBASE_STORAGE_BUCKET',
  'VITE_FIREBASE_APP_ID',
  'VITE_USE_AUTH_EMULATOR',
]

function refuse(reason) {
  throw new Error(`Odmowa: ${reason}`)
}

/**
 * Checks that the build uses exactly what `.env.production` says. Vite fills every variable
 * missing there from `.env.local`, lets the shell override it and expands "$" in values, which
 * could mix two Firebase projects. `effectiveEnv` is the result: Vite's loadEnv('production').
 */
export function checkProductionEnv(envText, effectiveEnv) {
  const env = parseEnv(envText)
  const missing = REQUIRED.filter((key) => !env[key]?.trim())
  if (missing.length > 0) refuse(`w .env.production brakuje: ${missing.join(', ')}. Wzór: .env.example.`)
  if (env.VITE_FIREBASE_TARGET !== 'production') refuse('VITE_FIREBASE_TARGET musi mieć wartość production.')
  if (env.VITE_USE_AUTH_EMULATOR !== 'false') refuse('VITE_USE_AUTH_EMULATOR musi mieć wartość false.')
  if (env.VITE_FIREBASE_PROJECT_ID.startsWith('demo-')) refuse('VITE_FIREBASE_PROJECT_ID to projekt emulatora (demo-).')
  assertProductionBucket(env.VITE_FIREBASE_STORAGE_BUCKET)

  const keys = new Set([...Object.keys(env), ...Object.keys(effectiveEnv)])
  const different = [...keys].filter((key) => key.startsWith('VITE_') && (env[key] ?? '') !== (effectiveEnv[key] ?? ''))
  if (different.length > 0) {
    refuse(
      `Vite użyłby innych wartości niż w .env.production: ${different.join(', ')}. ` +
        'Źródłem jest inny plik .env*, powłoka albo znak $ w wartości. Wpisz te zmienne w .env.production (mogą być puste).',
    )
  }

  return { projectId: env.VITE_FIREBASE_PROJECT_ID, bucket: env.VITE_FIREBASE_STORAGE_BUCKET }
}

/**
 * Runs before every production deploy: the right project, current rules and an untouched build
 * of the current code. `stamp` was written by build:production; `dist` and `sources` are the
 * hashes now.
 */
export function checkDeploy({ envText, effectiveEnv, projectId, localRules, productionRules, stamp, dist, sources }) {
  const expected = checkProductionEnv(envText, effectiveEnv)
  if (projectId !== expected.projectId) refuse('projekt wdrożenia jest inny niż w .env.production.')
  if (productionRules !== toProductionRules(localRules, expected.bucket)) {
    refuse('reguły produkcyjne są nieaktualne. Uruchom `npm run build:production`.')
  }
  if (stamp?.projectId !== expected.projectId || !dist || stamp.dist !== dist || stamp.sources !== sources) {
    refuse('dist/ nie jest aktualnym buildem produkcyjnym tego projektu. Uruchom `npm run build:production`.')
  }
}
