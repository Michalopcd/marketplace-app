import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { START_JS_LIMIT, startJs, startJsProblems } from './startJs.mjs'

let dist

beforeEach(() => {
  dist = mkdtempSync(join(tmpdir(), 'start-js-'))
  mkdirSync(join(dist, 'assets'))
  write(
    'index.html',
    '<script type="module" crossorigin src="/assets/index.js"></script><link rel="modulepreload" crossorigin href="/assets/ui.js">',
  )
  write('assets/index.js', 'import{a as e}from"./shared.js";import"./effect.js";const p=()=>import("./later.js");p(e)')
  write('assets/ui.js', 'export const b=1')
  write('assets/shared.js', 'var x=1;export*from"./deep.js";export{x as a}')
  write('assets/deep.js', 'export const c=1')
  write('assets/effect.js', '1')
  write('assets/later.js', 'const s="google.firestore.v1.Firestore"')
})

afterEach(() => rmSync(dist, { recursive: true }))

function write(file, text) {
  writeFileSync(join(dist, file), text)
}

describe('startJs', () => {
  it('counts the page scripts, preloads and all their static imports, but not import()', () => {
    const files = startJs(dist)
    expect(files.map(({ file }) => file).sort()).toEqual(
      ['deep', 'effect', 'index', 'shared', 'ui'].map((name) => `assets/${name}.js`),
    )
    expect(startJsProblems(files)).toEqual([])
  })

  it('reports Firestore reached through another file', () => {
    write('assets/deep.js', 'const s="google.firestore.v1.Firestore";export const c=s')
    expect(startJsProblems(startJs(dist))).toEqual([expect.stringContaining('assets/deep.js zawiera Firestore')])
  })

  it('reports a total at the limit, and a page without scripts', () => {
    const file = (gzip) => ({ file: 'assets/a.js', gzip, hasFirestore: false })
    expect(startJsProblems([file(START_JS_LIMIT - 1)])).toEqual([])
    expect(startJsProblems([file(START_JS_LIMIT)])).toEqual([expect.stringContaining('limit')])
    expect(startJsProblems([])).toHaveLength(1)
  })
})
