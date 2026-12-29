import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

/**
 * Issue #79: fonts are served with the app instead of Google Fonts, so no
 * stylesheet from another domain blocks the first paint. Read from disk, because
 * Vitest runs with `css: false` and would import an empty stylesheet.
 */
const read = (path) => readFileSync(new URL(path, import.meta.url))
const css = read('../src/styles/fonts.css').toString()
const allFaces = css.match(/@font-face\s*\{[^}]+\}/g) ?? []
/** The web fonts; the others only resize a font of the device (Issue #84). */
const faces = allFaces.filter((face) => face.includes('url('))

describe('self-hosted fonts', () => {
  it('loads nothing from another domain', () => {
    expect(read('../index.html').toString()).not.toMatch(/fonts\.(googleapis|gstatic)\.com/)
    expect(css).not.toMatch(/https?:\/\//)
  })

  it.each([
    ['Manrope', '400 700', 2],
    ['Bodoni Moda', '700', 1],
    ['DM Serif Display', '400', 4],
  ])('declares %s %s with font-display: swap', (family, weight, count) => {
    const own = faces.filter((face) => face.includes(`"${family}"`))
    expect(own).toHaveLength(count)
    for (const face of own) {
      expect(face).toContain(`font-weight: ${weight};`)
      expect(face).toContain('font-display: swap;')
    }
  })

  it('ships the real italic of the heading font, used by <em> in the HOME hero', () => {
    const italic = faces.filter((face) => face.includes('font-style: italic;'))
    expect(italic).toHaveLength(2)
    for (const face of italic) expect(face).toContain('"DM Serif Display"')
  })

  it('covers the Polish letters of latin-ext in the text and heading fonts', () => {
    for (const family of ['Manrope', 'DM Serif Display']) {
      const own = faces.filter((face) => face.includes(`"${family}"`))
      expect(own.some((face) => face.includes('U+0100-02BA')), family).toBe(true)
    }
  })

  // Issue #84: until the web font arrives the text has the same width, so nothing wraps
  // differently and the hero photo does not move (e2e/font-swap.spec.ts).
  it('shows a device font of the same width until the text font arrives', () => {
    const globals = read('../src/styles/globals.css').toString()
    expect(globals).toMatch(/--font-sans: "Manrope", "Manrope Roboto", "Manrope Arial",/)
    for (const [family, font] of [
      ['Manrope Roboto', 'Roboto'],
      ['Manrope Arial', 'Arial'],
    ]) {
      const own = allFaces.filter((face) => face.includes(`"${family}"`))
      expect(own.map((face) => face.match(/font-weight: ([^;]+);/)[1])).toEqual(['400 500', '600 700'])
      for (const face of own) {
        expect(face).toContain(`local("${font}`)
        expect(face).toMatch(/size-adjust: \d+(\.\d+)?%;/)
        expect(face).not.toContain('url(')
      }
    }
  })

  it('points every face at an existing WOFF2 file', () => {
    expect(faces).toHaveLength(7)
    for (const face of faces) {
      const url = face.match(/url\("([^"]+)"\)/)[1]
      expect(read(`../src/styles/${url}`).subarray(0, 4).toString(), url).toBe('wOF2')
    }
  })
})
