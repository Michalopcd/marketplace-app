// Backup and recovery of the dev:local emulator data (Issue #63). Every test works in its own
// temporary folder: nothing here touches the real .emulator-data/ or .emulator-backup/.
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { backupData, copyVerified, isCompleteExport, recoverExport } from './emulatorData.mjs'

let root

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'emulator-data-test-'))
})
afterEach(() => {
  rmSync(root, { recursive: true, force: true })
})

/** Writes a complete export like the Firebase CLI does, with `marker` in its Firestore data. */
function writeExport(dir, marker) {
  mkdirSync(join(dir, 'auth_export'), { recursive: true })
  mkdirSync(join(dir, 'firestore_export', 'all_namespaces', 'all_kinds'), { recursive: true })
  mkdirSync(join(dir, 'storage_export', 'blobs'), { recursive: true })
  writeFileSync(join(dir, 'auth_export', 'accounts.json'), `{"users":"${marker}"}`)
  writeFileSync(join(dir, 'firestore_export', 'firestore_export.overall_export_metadata'), marker)
  writeFileSync(join(dir, 'firestore_export', 'all_namespaces', 'all_kinds', 'output-0'), marker)
  writeFileSync(join(dir, 'storage_export', 'buckets.json'), '{}')
  writeFileSync(join(dir, 'storage_export', 'blobs', 'photo'), `photo-${marker}`)
  writeFileSync(
    join(dir, 'firebase-export-metadata.json'),
    JSON.stringify({
      firestore: { path: 'firestore_export', metadata_file: 'firestore_export/firestore_export.overall_export_metadata' },
      auth: { path: 'auth_export' },
      storage: { path: 'storage_export' },
    }),
  )
}

const marker = (dir) => readFileSync(join(dir, 'firestore_export', 'all_namespaces', 'all_kinds', 'output-0'), 'utf8')
const entries = () => readdirSync(root).sort()

/** A copy that fails half way: the metadata file arrives, the Firestore data does not. */
function failingCopy(src, dest) {
  mkdirSync(dest, { recursive: true })
  cpSync(join(src, 'firebase-export-metadata.json'), join(dest, 'firebase-export-metadata.json'))
  throw Object.assign(new Error('ENOSPC: no space left on device'), { code: 'ENOSPC' })
}

/** Windows keeps a handle open: the first `times` renames fail with EPERM. */
function lockedRename(times, rename) {
  let left = times
  return (from, to) => {
    if (left-- > 0) throw Object.assign(new Error(`EPERM: operation not permitted, rename '${from}'`), { code: 'EPERM' })
    rename(from, to)
  }
}

const noSleep = () => {}

describe('isCompleteExport', () => {
  it('accepts an export with every part its metadata names', () => {
    writeExport(join(root, 'data'), 'a')
    expect(isCompleteExport(join(root, 'data'))).toBe(true)
  })

  it('rejects a missing folder, a folder without metadata and a half-copied export', () => {
    expect(isCompleteExport(join(root, 'missing'))).toBe(false)
    mkdirSync(join(root, 'empty'))
    expect(isCompleteExport(join(root, 'empty'))).toBe(false)

    writeExport(join(root, 'half'), 'a')
    rmSync(join(root, 'half', 'firestore_export'), { recursive: true })
    expect(isCompleteExport(join(root, 'half'))).toBe(false)
  })

  it('rejects unreadable metadata', () => {
    writeExport(join(root, 'data'), 'a')
    writeFileSync(join(root, 'data', 'firebase-export-metadata.json'), '{not json')
    expect(isCompleteExport(join(root, 'data'))).toBe(false)
  })
})

describe('copyVerified', () => {
  it('replaces the target only with a verified copy and removes the replaced copy', () => {
    writeExport(join(root, 'src'), 'new')
    writeExport(join(root, 'dest'), 'old')

    copyVerified(join(root, 'src'), join(root, 'dest'), { sleep: noSleep })

    expect(marker(join(root, 'dest'))).toBe('new')
    expect(marker(join(root, 'src'))).toBe('new')
    expect(entries()).toEqual(['dest', 'src'])
  })

  it('keeps the target and the source untouched when the copy fails half way', () => {
    writeExport(join(root, 'src'), 'new')
    writeExport(join(root, 'dest'), 'old')

    expect(() => copyVerified(join(root, 'src'), join(root, 'dest'), { copy: failingCopy, sleep: noSleep })).toThrow(/ENOSPC/)

    expect(marker(join(root, 'dest'))).toBe('old')
    expect(marker(join(root, 'src'))).toBe('new')
    expect(entries()).toEqual(['dest', 'src'])
  })

  it('keeps the target when the copy differs from the source', () => {
    writeExport(join(root, 'src'), 'new')
    writeExport(join(root, 'dest'), 'old')
    const copyWithoutPhoto = (src, dest) => {
      cpSync(src, dest, { recursive: true })
      rmSync(join(dest, 'storage_export', 'blobs', 'photo'))
    }

    expect(() => copyVerified(join(root, 'src'), join(root, 'dest'), { copy: copyWithoutPhoto, sleep: noSleep })).toThrow(/differs/)

    expect(marker(join(root, 'dest'))).toBe('old')
    expect(entries()).toEqual(['dest', 'src'])
  })

  it('waits out a Windows EPERM lock on rename', () => {
    writeExport(join(root, 'src'), 'new')
    writeExport(join(root, 'dest'), 'old')
    const rename = lockedRename(2, renameSync)

    copyVerified(join(root, 'src'), join(root, 'dest'), { rename, sleep: noSleep })

    expect(marker(join(root, 'dest'))).toBe('new')
    expect(entries()).toEqual(['dest', 'src'])
  })

  it('keeps the old target in place when EPERM never clears', () => {
    writeExport(join(root, 'src'), 'new')
    writeExport(join(root, 'dest'), 'old')

    expect(() =>
      copyVerified(join(root, 'src'), join(root, 'dest'), { rename: lockedRename(Infinity, () => {}), sleep: noSleep }),
    ).toThrow(/EPERM/)

    expect(marker(join(root, 'dest'))).toBe('old')
    expect(marker(join(root, 'src'))).toBe('new')
    expect(entries()).toEqual(['dest', 'src'])
  })
})

describe('backupData', () => {
  it('backs up complete data and replaces the previous backup only once the new one is verified', () => {
    writeExport(join(root, 'data'), 'today')
    writeExport(join(root, 'backup'), 'yesterday')

    expect(backupData(join(root, 'data'), join(root, 'backup'), { sleep: noSleep })).toBe('saved')

    expect(marker(join(root, 'backup'))).toBe('today')
    expect(marker(join(root, 'data'))).toBe('today')
  })

  it('never overwrites the backup with incomplete data', () => {
    writeExport(join(root, 'data'), 'today')
    rmSync(join(root, 'data', 'auth_export'), { recursive: true })
    writeExport(join(root, 'backup'), 'yesterday')

    expect(backupData(join(root, 'data'), join(root, 'backup'), { sleep: noSleep })).toBe('incomplete')

    expect(marker(join(root, 'backup'))).toBe('yesterday')
  })

  it('keeps the previous backup when copying fails', () => {
    writeExport(join(root, 'data'), 'today')
    writeExport(join(root, 'backup'), 'yesterday')

    expect(backupData(join(root, 'data'), join(root, 'backup'), { copy: failingCopy, sleep: noSleep })).toBe('failed')

    expect(marker(join(root, 'backup'))).toBe('yesterday')
    expect(marker(join(root, 'data'))).toBe('today')
    expect(entries()).toEqual(['backup', 'data'])
  })

  it('does nothing on the first start, when there is no data yet', () => {
    expect(backupData(join(root, 'data'), join(root, 'backup'), { sleep: noSleep })).toBe('none')
    expect(entries()).toEqual([])
  })
})

describe('recoverExport', () => {
  const startedAt = Date.now() - 1_000
  const old = (dir) => utimesSync(dir, new Date(startedAt - 60_000), new Date(startedAt - 60_000))

  it('does nothing when the export reached .emulator-data', () => {
    writeExport(join(root, 'data'), 'saved')
    writeExport(join(root, 'firebase-export-1'), 'other')

    expect(recoverExport({ root, dataDir: join(root, 'data'), startedAt, sleep: noSleep }).status).toBe('ok')
    expect(entries()).toEqual(['data', 'firebase-export-1'])
  })

  it('puts the export of this session in place and removes it only after a verified copy', () => {
    writeExport(join(root, 'firebase-export-1'), 'session')

    const result = recoverExport({ root, dataDir: join(root, 'data'), startedAt, sleep: noSleep })

    expect(result.status).toBe('recovered')
    expect(marker(join(root, 'data'))).toBe('session')
    expect(entries()).toEqual(['data'])
  })

  it('keeps an incomplete .emulator-data aside instead of deleting it', () => {
    writeExport(join(root, 'data'), 'partial')
    rmSync(join(root, 'data', 'storage_export'), { recursive: true })
    writeExport(join(root, 'firebase-export-1'), 'session')

    recoverExport({ root, dataDir: join(root, 'data'), startedAt, sleep: noSleep })

    expect(marker(join(root, 'data'))).toBe('session')
    const kept = entries().filter((name) => name.startsWith('data.incomplete-'))
    expect(kept).toHaveLength(1)
    expect(marker(join(root, kept[0]))).toBe('partial')
  })

  it('ignores exports from before this session and incomplete ones', () => {
    writeExport(join(root, 'firebase-export-old'), 'old')
    old(join(root, 'firebase-export-old'))
    writeExport(join(root, 'firebase-export-half'), 'half')
    rmSync(join(root, 'firebase-export-half', 'auth_export'), { recursive: true })

    expect(recoverExport({ root, dataDir: join(root, 'data'), startedAt, sleep: noSleep }).status).toBe('missing')
    expect(entries()).toEqual(['firebase-export-half', 'firebase-export-old'])
  })

  it('keeps the export folder and the data when copying fails', () => {
    writeExport(join(root, 'firebase-export-1'), 'session')

    const result = recoverExport({ root, dataDir: join(root, 'data'), startedAt, copy: failingCopy, sleep: noSleep })

    expect(result.status).toBe('failed')
    expect(result.source).toBe(join(root, 'firebase-export-1'))
    expect(marker(join(root, 'firebase-export-1'))).toBe('session')
    expect(existsSync(join(root, 'data'))).toBe(false)
    expect(entries()).toEqual(['firebase-export-1'])
  })
})
