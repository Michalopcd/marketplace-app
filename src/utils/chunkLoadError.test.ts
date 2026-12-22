import { describe, expect, it } from 'vitest'
import { isChunkLoadError } from './chunkLoadError'

describe('isChunkLoadError', () => {
  it.each([
    'Failed to fetch dynamically imported module: http://x/src/pages/Favorites.tsx',
    'error loading dynamically imported module: http://x/assets/Favorites.js',
    'Importing a module script failed.',
  ])('recognises a failed page module load: %s', (message) => {
    expect(isChunkLoadError(new TypeError(message))).toBe(true)
  })

  it('does not treat other errors as a failed module load', () => {
    expect(isChunkLoadError(new Error('render failed'))).toBe(false)
    expect(isChunkLoadError('Failed to fetch dynamically imported module')).toBe(false)
    expect(isChunkLoadError(null)).toBe(false)
  })
})
