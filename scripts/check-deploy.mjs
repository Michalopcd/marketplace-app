// Runs before every deploy with firebase.production.json (Issue #84). A non-zero exit code
// stops the Firebase CLI before anything is uploaded. GCLOUD_PROJECT is set by the CLI.
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadEnv } from 'vite'
import { hashFiles, SOURCES } from './buildStamp.mjs'
import { checkDeploy } from './productionEnv.mjs'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const read = (...path) => (existsSync(join(root, ...path)) ? readFileSync(join(root, ...path), 'utf8') : null)

try {
  checkDeploy({
    envText: read('.env.production') ?? '',
    effectiveEnv: loadEnv('production', root),
    projectId: process.env.GCLOUD_PROJECT,
    localRules: read('firestore.rules') ?? '',
    productionRules: read('.firebase-production', 'firestore.rules'),
    stamp: JSON.parse(read('.firebase-production', 'build.json') ?? 'null'),
    dist: hashFiles(root, ['dist']),
    sources: hashFiles(root, SOURCES),
  })
} catch (error) {
  console.error(`[deploy] ${error.message}`)
  // Not 1: on Windows the CLI's cross-spawn then reports a misleading "ENOENT" crash.
  process.exitCode = 2
}
