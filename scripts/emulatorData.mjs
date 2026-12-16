// Backup and recovery of the dev:local emulator data (Issue #63).
//
// Rules: a folder is only ever replaced by a copy that is complete and verified; the folder it
// replaces stays in place until then; on any failure the source, the target and every export
// folder stay as they were. Windows may lock a folder for a moment (EPERM), so renames are retried.
//
// The file operations can be swapped in tests, which run in their own temporary folders.
import { cpSync, existsSync, readFileSync, readdirSync, renameSync, rmSync, statSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'

const METADATA = 'firebase-export-metadata.json'
const RENAME_ATTEMPTS = 10
const RENAME_DELAY_MS = 300

/** Blocks the thread for `ms`: used only while waiting for a Windows file lock. */
function sleepSync(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)
}

const stamp = () => `${Date.now()}-${process.pid}`

/** Does `dir` hold an export with every part its metadata names? */
export function isCompleteExport(dir) {
  const metadataPath = join(dir, METADATA)
  if (!existsSync(metadataPath)) return false
  try {
    const metadata = JSON.parse(readFileSync(metadataPath, 'utf8'))
    const parts = [
      metadata.auth?.path,
      metadata.firestore?.path,
      metadata.firestore?.metadata_file,
      metadata.storage?.path,
    ].filter((part) => typeof part === 'string')
    return parts.length > 0 && parts.every((part) => existsSync(join(dir, part)))
  } catch {
    return false
  }
}

/** Relative path and size of every file under `dir`. */
function fileList(dir, prefix = '') {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name)
    const name = join(prefix, entry.name)
    return entry.isDirectory() ? fileList(path, name) : [`${name}:${statSync(path).size}`]
  })
}

const sameFiles = (a, b) => fileList(a).sort().join('\n') === fileList(b).sort().join('\n')

function renameRetrying(from, to, rename, sleep) {
  for (let attempt = 1; ; attempt++) {
    try {
      rename(from, to)
      return
    } catch (error) {
      const locked = error?.code === 'EPERM' || error?.code === 'EBUSY' || error?.code === 'EACCES'
      if (!locked || attempt >= RENAME_ATTEMPTS) throw error
      sleep(RENAME_DELAY_MS)
    }
  }
}

/**
 * Replaces `target` with a verified copy of `source`:
 * 1. copy to a staging folder next to `target` and compare it with `source`;
 * 2. move the old `target` aside, move the staging folder into place;
 * 3. only then remove the old `target` – or keep it under `keepOldAs`.
 * Any failure removes only the staging folder and leaves `source` and `target` as they were.
 */
export function copyVerified(source, target, options = {}) {
  const { copy = (src, dest) => cpSync(src, dest, { recursive: true }), rename = renameSync, sleep = sleepSync, keepOldAs } = options
  const id = stamp()
  const staging = join(dirname(target), `${basename(target)}.staging-${id}`)
  const previous = keepOldAs ?? join(dirname(target), `${basename(target)}.previous-${id}`)

  try {
    copy(source, staging)
    if (!sameFiles(source, staging)) throw new Error(`The copy of ${source} differs from the source.`)
  } catch (error) {
    rmSync(staging, { recursive: true, force: true })
    throw error
  }

  const hadTarget = existsSync(target)
  try {
    if (hadTarget) renameRetrying(target, previous, rename, sleep)
  } catch (error) {
    rmSync(staging, { recursive: true, force: true })
    throw error
  }

  try {
    renameRetrying(staging, target, rename, sleep)
  } catch (error) {
    // Put the old folder back; if even that fails, it stays complete under its new name.
    if (hadTarget) {
      try {
        renameRetrying(previous, target, rename, sleep)
      } catch {
        error.message += ` The previous data is kept in ${previous}.`
      }
    }
    rmSync(staging, { recursive: true, force: true })
    throw error
  }

  if (hadTarget && keepOldAs === undefined) rmSync(previous, { recursive: true, force: true })
}

/**
 * Copies complete data to the backup folder before a start. The previous backup is replaced
 * only by a verified copy, and never by incomplete data.
 * @returns {'saved' | 'none' | 'incomplete' | 'failed'}
 */
export function backupData(dataDir, backupDir, options = {}) {
  if (!existsSync(dataDir)) return 'none'
  if (!isCompleteExport(dataDir)) return 'incomplete'
  try {
    copyVerified(dataDir, backupDir, options)
    return 'saved'
  } catch (error) {
    options.onError?.(error)
    return 'failed'
  }
}

/**
 * After the CLI stopped: if its export could not be renamed into `dataDir` (Windows EPERM),
 * copies the newest complete export of this session into place. An incomplete `dataDir` is kept
 * aside as `<dataDir>.incomplete-<id>`; the export folder is removed only after a verified copy.
 * @returns {{ status: 'ok' | 'recovered' | 'missing' | 'failed', source?: string, error?: Error }}
 */
export function recoverExport({ root, dataDir, startedAt, ...options }) {
  if (isCompleteExport(dataDir)) return { status: 'ok' }

  const candidates = readdirSync(root)
    .filter((name) => name.startsWith('firebase-export-'))
    .map((name) => join(root, name))
    .filter((dir) => statSync(dir).mtimeMs >= startedAt && isCompleteExport(dir))
    .sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)
  if (candidates.length === 0) return { status: 'missing' }

  const source = candidates[0]
  const keepOldAs = join(dirname(dataDir), `${basename(dataDir)}.incomplete-${stamp()}`)
  try {
    copyVerified(source, dataDir, { ...options, keepOldAs })
  } catch (error) {
    return { status: 'failed', source, error }
  }
  if (sameFiles(source, dataDir)) rmSync(source, { recursive: true, force: true })
  return { status: 'recovered', source }
}
