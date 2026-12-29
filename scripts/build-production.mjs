// `npm run build:production` (Issue #84): checks .env.production, builds the app and writes the
// production Firestore rules and the build's stamp to .firebase-production/ (ignored by git).
// It deploys nothing and does not contact Firebase.
import { execSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadEnv } from 'vite'
import { hashFiles, SOURCES } from './buildStamp.mjs'
import { checkProductionEnv } from './productionEnv.mjs'
import { toProductionRules } from './productionRules.mjs'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const output = join(root, '.firebase-production')

try {
  const envFile = join(root, '.env.production')
  if (!existsSync(envFile)) throw new Error('Odmowa: brak pliku .env.production. Utwórz go według .env.example.')
  const { projectId, bucket } = checkProductionEnv(readFileSync(envFile, 'utf8'), loadEnv('production', root))
  const rules = toProductionRules(readFileSync(join(root, 'firestore.rules'), 'utf8'), bucket)
  const sources = hashFiles(root, SOURCES)

  // A NODE_ENV left in the shell would make Vite build a development version.
  execSync('npm run build', { cwd: root, stdio: 'inherit', env: { ...process.env, NODE_ENV: 'production' } })

  mkdirSync(output, { recursive: true })
  writeFileSync(join(output, 'firestore.rules'), rules)
  writeFileSync(join(output, 'build.json'), JSON.stringify({ projectId, sources, dist: hashFiles(root, ['dist']) }, null, 2))
  console.log('[build:production] Gotowe: dist/ i .firebase-production/. Niczego nie wdrożono.')
} catch (error) {
  console.error(`[build:production] ${error.message}`)
  process.exitCode = 1
}
