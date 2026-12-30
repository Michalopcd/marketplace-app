// Production configuration (Issue #84): pure checks, no build, network or real project.
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parseEnv } from 'node:util'
import { describe, expect, it } from 'vitest'
import { hashFiles } from './buildStamp.mjs'
import { checkDeploy, checkProductionEnv } from './productionEnv.mjs'
import { storageOriginPattern, toProductionRules } from './productionRules.mjs'

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8')
const readJson = (file) => JSON.parse(read(file))

const ENV = `
VITE_FIREBASE_TARGET=production
VITE_FIREBASE_API_KEY=secret-looking-value
VITE_FIREBASE_AUTH_DOMAIN=sample-shop.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=sample-shop
VITE_FIREBASE_STORAGE_BUCKET=sample-shop.firebasestorage.app
VITE_FIREBASE_APP_ID=1:1:web:1
VITE_USE_AUTH_EMULATOR=false
`
const without = (key) => ENV.replace(new RegExp(`^${key}=.*$`, 'm'), '')
const withValue = (key, value) => `${without(key)}\n${key}=${value}\n`

/** What Vite would really build in: the file plus whatever other sources add or change. */
const effective = (text, changes = {}) => ({ ...parseEnv(text), ...changes })
const check = (text, changes) => checkProductionEnv(text, effective(text, changes))

describe('checkProductionEnv', () => {
  it('returns the project and bucket of a complete .env.production', () => {
    expect(check(ENV)).toEqual({
      projectId: 'sample-shop',
      bucket: 'sample-shop.firebasestorage.app',
    })
  })

  it.each(['API_KEY', 'AUTH_DOMAIN', 'PROJECT_ID', 'STORAGE_BUCKET', 'APP_ID'])(
    'names a missing VITE_FIREBASE_%s: Vite would silently take it from .env.local',
    (name) => {
      expect(() => check(without(`VITE_FIREBASE_${name}`))).toThrow(`VITE_FIREBASE_${name}`)
    },
  )

  it.each([
    ['another target', withValue('VITE_FIREBASE_TARGET', 'emulator')],
    ['emulators on', withValue('VITE_USE_AUTH_EMULATOR', 'true')],
    ['no emulator setting, which .env.local could then turn on', without('VITE_USE_AUTH_EMULATOR')],
    ['a demo project', withValue('VITE_FIREBASE_PROJECT_ID', 'demo-now-marketplace')],
    ['a demo bucket', withValue('VITE_FIREBASE_STORAGE_BUCKET', 'demo-now-marketplace.firebasestorage.app')],
    ['a bucket address in place of its name', withValue('VITE_FIREBASE_STORAGE_BUCKET', 'gs://sample-shop.appspot.com')],
  ])('refuses %s', (_, text) => {
    expect(() => check(text)).toThrow(/Odmowa/)
  })

  it.each([
    ['a value changed by the shell or .env.production.local', { VITE_FIREBASE_PROJECT_ID: 'other' }],
    ['an optional value taken from .env.local', { VITE_FIREBASE_MESSAGING_SENDER_ID: '123' }],
    ['a variable the file does not know', { VITE_EMULATOR_PROJECT_ID: 'demo-x' }],
    ['a value Vite reads differently (a "$" in it)', { VITE_FIREBASE_API_KEY: 'secret' }],
  ])('refuses %s and names the variable', (_, changes) => {
    expect(() => check(ENV, changes)).toThrow(Object.keys(changes)[0])
  })

  it('accepts empty variables from other files', () => {
    expect(() => check(ENV, { VITE_AUTH_EMULATOR_URL: '' })).not.toThrow()
  })

  it('never prints a value', () => {
    expect(() => check(without('VITE_FIREBASE_APP_ID'))).toThrow(/^(?!.*secret-looking-value)/s)
  })
})

describe('toProductionRules', () => {
  const local = read('firestore.rules')
  const bucket = 'sample-shop.firebasestorage.app'

  it('changes only the allowed Storage address', () => {
    const production = toProductionRules(local, bucket)
    const changed = production.split(/\r?\n/).filter((line, i) => line !== local.split(/\r?\n/)[i])
    expect(changed).toHaveLength(1)
    expect(changed[0]).toContain('https://firebasestorage[.]googleapis[.]com/v0/b/sample-shop[.]firebasestorage[.]app/o/')
  })

  it('leaves no emulator address in the code', () => {
    const code = toProductionRules(local, bucket).replace(/\/\/ .*$/gm, '')
    expect(code).not.toMatch(/127|localhost|demo-/)
  })

  it('escapes every dot of the bucket', () => {
    expect(storageOriginPattern('a.b-c_d.e')).toBe('https://firebasestorage[.]googleapis[.]com/v0/b/a[.]b-c_d[.]e/o/')
  })

  it.each(['', 'demo-x.firebasestorage.app', 'a', 'Bucket', "a'b", 'a|b', 'a/b', 'a.*b', 'a b', '.abc', 'abc.'])(
    'refuses the bucket "%s"',
    (name) => {
      expect(() => toProductionRules(local, name)).toThrow(/Odmowa/)
    },
  )

  it('refuses rules in which the address is missing or repeated', () => {
    expect(() => toProductionRules('service cloud.firestore {}', bucket)).toThrow(/Odmowa/)
    expect(() => toProductionRules(local + local, bucket)).toThrow(/Odmowa/)
  })
})

describe('toProductionRules: addresses outside storageOrigin()', () => {
  const local = read('firestore.rules')
  const withCode = (code) => local.replace('    function isSignedIn', `    ${code}\n    function isSignedIn`)

  it.each([
    "function other() { return 'http://127[.]0[.]0[.]1:9199/'; }",
    "function other() { return 'http://localhost:9199/'; }",
    "function other() { return 'https://firebasestorage[.]googleapis[.]com/v0/b/other/o/'; }",
    "function other() { return 'demo-now-marketplace'; }",
  ])('refuses %s', (code) => {
    expect(() => toProductionRules(withCode(code), 'my-demo-shop.appspot.com')).toThrow(/Odmowa/)
  })

  it('allows them in comments, and a bucket with "demo-" inside its name', () => {
    expect(() => toProductionRules(withCode('// e.g. http://127.0.0.1:9199'), 'my-demo-shop.appspot.com')).not.toThrow()
  })
})

describe('hashFiles', () => {
  it('changes with the content, the name and the number of files, and is stable otherwise', () => {
    const root = mkdtempSync(join(tmpdir(), 'now-stamp-'))
    mkdirSync(join(root, 'dist', 'assets'), { recursive: true })
    writeFileSync(join(root, 'dist', 'assets', 'a.js'), 'one')
    const first = hashFiles(root, ['dist'])
    expect(hashFiles(root, ['dist'])).toBe(first)

    writeFileSync(join(root, 'dist', 'assets', 'a.js'), 'two')
    const second = hashFiles(root, ['dist'])
    writeFileSync(join(root, 'dist', 'b.js'), '')
    const third = hashFiles(root, ['dist'])
    expect(new Set([first, second, third]).size).toBe(3)
  })

  it('gives null when something is missing', () => {
    expect(hashFiles(tmpdir(), ['no-such-folder-of-now'])).toBeNull()
  })
})

describe('checkDeploy', () => {
  const rules = read('firestore.rules')
  const valid = {
    envText: ENV,
    effectiveEnv: effective(ENV),
    projectId: 'sample-shop',
    localRules: rules,
    productionRules: toProductionRules(rules, 'sample-shop.firebasestorage.app'),
    stamp: { projectId: 'sample-shop', dist: 'hash-of-dist', sources: 'hash-of-sources' },
    dist: 'hash-of-dist',
    sources: 'hash-of-sources',
  }

  it('accepts a fresh production build of the same project', () => {
    expect(() => checkDeploy(valid)).not.toThrow()
  })

  it.each([
    ['another project than in .env.production', { projectId: 'other-shop' }],
    ['the demo project', { projectId: 'demo-now-marketplace' }],
    ['rules that were not generated', { productionRules: null }],
    ['rules older than firestore.rules', { productionRules: 'old' }],
    ['the local rules', { productionRules: rules }],
    ['a build that was never made with build:production', { stamp: null }],
    ['a missing dist/', { dist: null }],
    ['a dist/ made or changed later, e.g. by npm run build', { dist: 'other' }],
    ['a dist/ older than the code', { sources: 'other' }],
    ['a build of a project with a similar name', { stamp: { projectId: 'my-sample-shop', dist: 'hash-of-dist', sources: 'hash-of-sources' } }],
    ['a value from outside .env.production', { effectiveEnv: effective(ENV, { VITE_FIREBASE_APP_ID: 'other' }) }],
  ])('refuses %s', (_, change) => {
    expect(() => checkDeploy({ ...valid, ...change })).toThrow(/Odmowa/)
  })
})

describe('Firebase configuration files', () => {
  const production = readJson('firebase.production.json')

  it('uses the demo project by default, so a forgotten --project never means production', () => {
    expect(readJson('.firebaserc').projects.default).toBe('demo-now-marketplace')
  })

  it.each(['firebase.json', 'firebase.local.json'])('%s cannot deploy anything', (file) => {
    const config = readJson(file)
    expect(config).not.toHaveProperty('hosting')
    for (const service of ['firestore', 'storage']) {
      expect(config[service].predeploy).toBe('node scripts/refuse-deploy.mjs')
    }
  })

  it('checks every production deploy target first', () => {
    for (const service of ['firestore', 'storage', 'hosting']) {
      expect(production[service].predeploy).toBe('node scripts/check-deploy.mjs')
    }
  })

  it('deploys the generated Firestore rules, never the local ones', () => {
    expect(production.firestore.rules).toBe('.firebase-production/firestore.rules')
    expect(production.storage.rules).toBe('storage.rules')
    expect(read('.gitignore')).toMatch(/^\/\.firebase-production\/$/m)
  })

  it('has a valid index file', () => {
    expect(production.firestore.indexes).toBe('firestore.indexes.json')
    // Which indexes the queries need: src/services/firestore/listingsQuery.test.ts.
    expect(readJson('firestore.indexes.json').indexes.length).toBeGreaterThan(0)
  })

  it('starts no emulator of Auth, Firestore or Storage from the production file', () => {
    expect(Object.keys(production.emulators).sort()).toEqual(['hosting', 'singleProjectMode', 'ui'])
  })
})
