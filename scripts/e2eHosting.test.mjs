// @vitest-environment node
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { E2E_PORT, toE2eHosting } from './e2eHosting.mjs'

const root = resolve(import.meta.dirname, '..')
const production = JSON.parse(readFileSync(resolve(root, 'firebase.production.json'), 'utf8'))
const e2e = toE2eHosting(production)

describe('Hosting of the built app in E2E tests (Issue #84)', () => {
  it('keeps the rewrites, headers and ignored files of production', () => {
    const { rewrites, headers, ignore } = production.hosting
    expect(rewrites.length).toBeGreaterThan(0)
    expect(headers.length).toBeGreaterThan(0)
    expect(e2e.hosting).toMatchObject({ rewrites, headers, ignore })
  })

  it('runs only Hosting, on this computer and on the port of the tests', () => {
    expect(Object.keys(e2e)).toEqual(['hosting', 'emulators'])
    expect(e2e.emulators.hosting).toEqual({ host: '127.0.0.1', port: E2E_PORT })
    expect(readFileSync(resolve(root, 'playwright.config.ts'), 'utf8')).toMatch(new RegExp(`^const E2E_PORT = ${E2E_PORT}\r?$`, 'm'))
  })

  it('refuses every deploy', () => {
    const [, script] = e2e.hosting.predeploy.split(' ')
    expect(script).toMatch(/refuse-deploy\.mjs$/)
    expect(existsSync(resolve(root, '.e2e-build', script))).toBe(true)
  })
})
