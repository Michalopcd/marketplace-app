// Starts the app on the local Firebase Emulators with persistent data (Issue #63).
//
// Why a script and not a plain npm command:
// 1. Isolation: the Storage emulator keeps its files in `<os tmpdir>/firebase/storage/blobs` and
//    deletes that whole folder when it stops. With the default TEMP it would delete the files of
//    the E2E emulators too, so TEMP/TMP/TMPDIR point to `.emulator-tmp/` for every child process.
// 2. One export: `emulators:exec` exports twice on Windows (once for Ctrl+C, once more when Vite,
//    which got the same Ctrl+C, exits). The two exports race and the second one failed with EPERM
//    after the CLI had already deleted `.emulator-data/`. Here `emulators:start` exports once and
//    Vite runs as a separate child process.
// 3. Safety: complete data is copied to `.emulator-backup/` before every start, and an export that
//    was written but could not be renamed is copied into `.emulator-data/`. Both only ever replace
//    a folder with a verified copy (`scripts/emulatorData.mjs`).
// 4. Ctrl+C: the terminal already sends it to every process of the console (Windows) or of the
//    foreground process group (macOS, Linux). Sending the CLI a second SIGINT would make it stop at
//    once without exporting, so a Ctrl+C is never forwarded; only SIGTERM is.
//
// No new dependencies: Node built-ins plus firebase-tools and vite from devDependencies.
import { spawn } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { backupData, recoverExport } from './emulatorData.mjs'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const dataDir = join(root, '.emulator-data')
const backupDir = join(root, '.emulator-backup')
const tmpDir = join(root, '.emulator-tmp')
const project = 'demo-now-marketplace-local'
const hubUrl = 'http://127.0.0.1:4401/emulators'
const appUrl = 'http://127.0.0.1:5173/'
const required = ['auth', 'firestore', 'storage']

const log = (message) => console.log(`[dev:local] ${message}`)
const require = createRequire(import.meta.url)
const packageDir = (name) => dirname(require.resolve(`${name}/package.json`))
const env = { ...process.env, TEMP: tmpDir, TMP: tmpDir, TMPDIR: tmpDir }
const startedAt = Date.now()

mkdirSync(tmpDir, { recursive: true })

// The last good data, in case an export is interrupted or damaged.
const backup = backupData(dataDir, backupDir, { onError: (error) => log(`Backup failed: ${error.message}`) })
if (backup === 'saved') log('Copied .emulator-data/ to .emulator-backup/ before starting.')
if (backup === 'incomplete') log('WARNING: .emulator-data/ is incomplete; .emulator-backup/ was left unchanged.')
if (backup === 'failed') log('WARNING: the backup failed; the previous .emulator-backup/ was left unchanged.')

const emulators = spawn(
  process.execPath,
  [
    join(packageDir('firebase-tools'), 'lib', 'bin', 'firebase.js'),
    'emulators:start',
    '--config', 'firebase.local.json',
    '--only', required.join(','),
    '--project', project,
    '--import', dataDir,
    '--export-on-exit', dataDir,
  ],
  { cwd: root, env, stdio: 'inherit' },
)

let vite = null
let stopping = false
let emulatorsExited = false

async function emulatorsReady() {
  try {
    const response = await fetch(hubUrl)
    if (!response.ok) return false
    const running = await response.json()
    return required.every((name) => name in running)
  } catch {
    return false
  }
}

async function startViteWhenReady() {
  while (!stopping && !emulatorsExited) {
    if (await emulatorsReady()) {
      vite = spawn(
        process.execPath,
        [join(packageDir('vite'), 'bin', 'vite.js'), '--mode', 'emulators', '--host', '127.0.0.1', '--port', '5173', '--strictPort'],
        { cwd: root, env, stdio: 'inherit' },
      )
      vite.on('exit', (code) => {
        if (!stopping && code !== 0) log(`Vite stopped (code ${code}). Press Ctrl+C once to save the data and exit.`)
      })
      log(`App: ${appUrl}  –  press Ctrl+C once to stop and save the data.`)
      return
    }
    await new Promise((done) => setTimeout(done, 500))
  }
}

/** If the CLI wrote an export but could not rename it (Windows EPERM), put it in place. */
function recover() {
  const result = recoverExport({ root, dataDir, startedAt })
  if (result.status === 'recovered') log('The export could not be renamed (Windows file lock); copied it to .emulator-data/ instead.')
  if (result.status === 'failed') {
    log(`WARNING: could not copy the export into .emulator-data/: ${result.error.message}`)
    log(`The saved data is kept in ${result.source}.`)
  }
  if (result.status === 'missing') log('WARNING: the export did not finish. The data from before this session is in .emulator-backup/.')
  return result.status === 'ok' || result.status === 'recovered'
}

const announceStop = () => {
  if (stopping) return false
  stopping = true
  log('Saving emulator data to .emulator-data/ – do not close this window…')
  return true
}
// Ctrl+C already reached the Firebase CLI and Vite: only wait for the export.
process.on('SIGINT', announceStop)
// SIGTERM (e.g. `kill <pid>`) reaches only this process: pass one SIGINT on, so the CLI exports.
process.on('SIGTERM', () => {
  if (!announceStop()) return
  emulators.kill('SIGINT')
  vite?.kill('SIGTERM')
})

emulators.on('exit', (code, signal) => {
  emulatorsExited = true
  if (vite && vite.exitCode === null) vite.kill()
  const dataSaved = recover()
  // Non-zero when the CLI failed or was killed by a signal, or when the data is not in place.
  const exitCode = signal !== null ? 1 : (code ?? 1) || (dataSaved ? 0 : 1)
  if (signal !== null || code !== 0) log(`The Firebase CLI stopped with ${signal ?? `code ${code}`}.`)
  log(stopping ? 'Stopped. It is now safe to close this window.' : 'Emulators stopped.')
  process.exit(exitCode)
})
emulators.on('error', (error) => {
  log(`Could not start the Firebase CLI: ${error.message}`)
  process.exit(1)
})

void startViteWhenReady()
