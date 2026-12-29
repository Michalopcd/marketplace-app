import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing'
import firebase from 'firebase/compat/app'
import 'firebase/compat/firestore'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

export { assertFails, assertSucceeds }
export type { RulesTestEnvironment }

const ROOT = resolve(import.meta.dirname, '../..')

export function readRules(name: string): string {
  return readFileSync(resolve(ROOT, name), 'utf-8')
}

/** `rules`: the emulator rules by default, or a variant of them, e.g. the production one (Issue #84). */
export async function setupFirestoreEnv(
  projectId: string,
  rules = readRules('firestore.rules'),
): Promise<RulesTestEnvironment> {
  return initializeTestEnvironment({
    projectId,
    firestore: {
      rules,
      host: '127.0.0.1',
      port: 8080,
    },
  })
}

export async function setupStorageEnv(projectId: string): Promise<RulesTestEnvironment> {
  return initializeTestEnvironment({
    projectId,
    storage: {
      rules: readRules('storage.rules'),
      host: '127.0.0.1',
      port: 9199,
    },
  })
}

export function serverTimestamp() {
  return firebase.firestore.FieldValue.serverTimestamp()
}
