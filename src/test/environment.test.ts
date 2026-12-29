import { describe, expect, it } from 'vitest'
import { resolveFirebaseSetup } from '../services/firebaseConfig'

/** Issue #84: whatever is in .env.local or .env.production, unit tests have no Firebase to connect to. */
describe('environment of the unit tests', () => {
  it('has no value of a real project and opens no Firebase', () => {
    const names = Object.keys(import.meta.env).filter((key) => key.startsWith('VITE_'))
    expect(names).toContain('VITE_FIREBASE_PROJECT_ID')
    // Names only: a failure must not print the values.
    expect(names.filter((key) => (import.meta.env as Record<string, unknown>)[key] !== '')).toEqual([])
    expect(() => resolveFirebaseSetup(import.meta.env)).toThrow(/npm run dev:local/)
  })
})

/** The sample catalogue belongs to the tests and `npm run seed:local`, not to the app (Issue #84). */
describe('sample data', () => {
  it('is imported by no application file', () => {
    const sources = import.meta.glob<string>(['/src/**/*.{ts,tsx}', '!/src/**/*.test.*', '!/src/{test,data}/**'], {
      query: '?raw',
      import: 'default',
      eager: true,
    })
    const files = Object.keys(sources)
    expect(files.length).toBeGreaterThan(50)
    expect(files.filter((file) => /['"][^'"]*\/data\/mock/.test(sources[file]))).toEqual([])
  })
})
