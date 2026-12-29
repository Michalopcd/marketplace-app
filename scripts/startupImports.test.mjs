import { existsSync, readFileSync, statSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * Issue #84: Firestore is the largest library of the app, so it must not be part of the code
 * loaded before the first render. One ordinary import anywhere on that path would bring it
 * back unnoticed; `import type` and `import()` are fine.
 */
const STATIC_IMPORT = /^(?:import|export)\s+(?!type\b)(?:[^'";]*?\sfrom\s+)?['"]([^'"]+)['"]/gm

function resolveFile(from, specifier) {
  const base = resolve(dirname(from), specifier)
  const candidates = [base, `${base}.ts`, `${base}.tsx`, `${base}/index.ts`, `${base}/index.tsx`]
  return candidates.find((file) => existsSync(file) && statSync(file).isFile()) ?? null
}

/** Every file and package reached from `entry` by static imports, with the file that imports it. */
function staticImports(entry) {
  const reached = new Map()
  const queue = [resolve(entry)]
  for (const file of queue) {
    if (!/\.tsx?$/.test(file)) continue
    for (const [, specifier] of readFileSync(file, 'utf8').matchAll(STATIC_IMPORT)) {
      const target = specifier.startsWith('.') ? resolveFile(file, specifier) : specifier
      if (target === null) throw new Error(`Cannot resolve ${specifier} from ${file}`)
      if (reached.has(target)) continue
      reached.set(target, file)
      if (specifier.startsWith('.')) queue.push(target)
    }
  }
  return reached
}

describe('code loaded on start', () => {
  const reached = staticImports('src/main.tsx')

  it('is followed through the whole app (the check itself works)', () => {
    expect(reached.has('firebase/auth')).toBe(true)
    expect(reached.has(resolve('src/services/listingsService.ts'))).toBe(true)
  })

  it.each(['firebase/firestore', 'firebase/storage'])('does not contain %s', (library) => {
    expect(reached.get(library)).toBeUndefined()
  })
})
