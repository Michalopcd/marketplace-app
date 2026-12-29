import html from '../../../index.html?raw'
import { describe, expect, it } from 'vitest'
import { HERO } from './homeContent'

/**
 * Issue #79: index.html preloads the hero photo (the LCP element) before the JS
 * renders it. The preload must name the same `srcset` and `sizes` as the <img>,
 * so the browser picks the same file for the screen and does not download two.
 */

describe('hero photo preload in index.html', () => {
  it('uses the same srcset and sizes as the hero <img>, with high priority', () => {
    expect(html).toContain(JSON.stringify(HERO.image.srcSet))
    expect(html).toContain(JSON.stringify(HERO.image.sizes))
    expect(html).toMatch(/fetchPriority\s*=\s*'high'/)
    expect(html).toMatch(/\.as\s*=\s*'image'/)
    expect(html).toMatch(/\.type\s*=\s*'image\/avif'/)
  })

  it('is added only on HOME, the one page that shows the photo', () => {
    // %BASE_URL% is replaced by Vite: '/' here, the repository path on GitHub Pages.
    expect(html).toMatch(/location\.pathname\s*===\s*'%BASE_URL%'/)
  })
})
