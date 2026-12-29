import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { HERO } from '../src/components/home/homeContent'

/** Issue #84: the hero photo comes with the app, in AVIF. */
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url))

/** Width and height written in the file itself. */
function avifSize(file) {
  const at = file.indexOf('ispe')
  return [file.readUInt32BE(at + 8), file.readUInt32BE(at + 12)]
}

describe('hero photo files', () => {
  it('every srcset entry is a local file of the named width and the photo’s proportions', () => {
    const entries = HERO.image.srcSet.split(', ').map((entry) => entry.split(' '))
    expect(entries.map(([, width]) => width)).toEqual(['480w', '720w', '1080w', '1440w'])
    for (const [url, width] of entries) {
      expect(url).toMatch(/^\/images\/home\/[\w-]+\.avif$/)
      const [w, h] = avifSize(read(`public${url}`))
      expect(`${w}w`, url).toBe(width)
      expect(h / w, url).toBeCloseTo(HERO.image.height / HERO.image.width, 2)
    }
  })

  it('a phone downloads at most 45 kB, half of the photo it replaced', () => {
    expect(read('public/images/home/hero-720.avif').length).toBeLessThan(45_000)
  })

  it('no photo of the app itself comes from another domain', () => {
    expect(read('index.html').toString()).not.toMatch(/https?:\/\//)
    expect(JSON.stringify(HERO)).not.toMatch(/https?:\/\//)
  })
})
