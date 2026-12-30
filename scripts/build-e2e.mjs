// Prepares .e2e-build/ for playwright.build.config.ts (Issue #84): the app built for the emulators
// (mode e2e) and a Hosting configuration with the rewrites and headers of production.
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'vite'
import { toE2eHosting } from './e2eHosting.mjs'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const output = join(root, '.e2e-build')

await build({ root, mode: 'e2e', logLevel: 'warn', build: { outDir: join(output, 'dist'), emptyOutDir: true } })
const production = JSON.parse(readFileSync(join(root, 'firebase.production.json'), 'utf8'))
writeFileSync(join(output, 'firebase.json'), JSON.stringify(toE2eHosting(production), null, 2))
