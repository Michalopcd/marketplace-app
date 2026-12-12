import { describe, expect, it } from 'vitest'
import { fitInFrame, MAIN_FRAME, MAX_INPUT_FILE_SIZE, MAX_OUTPUT_FILE_SIZE, THUMB_FRAME } from './imageSize'

describe('imageSize constants', () => {
  it('has correct frame dimensions', () => {
    expect(MAIN_FRAME).toEqual({ width: 1200, height: 900 })
    expect(THUMB_FRAME).toEqual({ width: 400, height: 300 })
  })

  it('has correct file size limits', () => {
    expect(MAX_INPUT_FILE_SIZE).toBe(5 * 1024 * 1024)
    expect(MAX_OUTPUT_FILE_SIZE).toBe(2 * 1024 * 1024)
  })
})

describe('fitInFrame', () => {
  it('returns original dimensions when image fits inside frame', () => {
    expect(fitInFrame({ width: 800, height: 600 }, MAIN_FRAME)).toEqual({ width: 800, height: 600 })
  })

  it('returns original dimensions when image equals frame exactly', () => {
    expect(fitInFrame({ width: 1200, height: 900 }, MAIN_FRAME)).toEqual({ width: 1200, height: 900 })
  })

  it('scales down landscape image wider than frame', () => {
    const result = fitInFrame({ width: 2400, height: 900 }, MAIN_FRAME)
    expect(result.width).toBe(1200)
    expect(result.height).toBe(450)
  })

  it('scales down portrait image taller than frame', () => {
    const result = fitInFrame({ width: 600, height: 1800 }, MAIN_FRAME)
    expect(result.width).toBe(300)
    expect(result.height).toBe(900)
  })

  it('scales down image exceeding both dimensions', () => {
    const result = fitInFrame({ width: 2400, height: 1800 }, MAIN_FRAME)
    expect(result.width).toBe(1200)
    expect(result.height).toBe(900)
  })

  it('preserves aspect ratio for wide panorama', () => {
    const result = fitInFrame({ width: 6000, height: 1000 }, MAIN_FRAME)
    expect(result.width).toBe(1200)
    expect(result.height).toBe(200)
  })

  it('preserves aspect ratio for tall portrait', () => {
    const result = fitInFrame({ width: 800, height: 4000 }, MAIN_FRAME)
    expect(result.width).toBe(180)
    expect(result.height).toBe(900)
  })

  it('does not upscale small images', () => {
    expect(fitInFrame({ width: 100, height: 80 }, MAIN_FRAME)).toEqual({ width: 100, height: 80 })
  })

  it('does not upscale small images for thumbnail frame', () => {
    expect(fitInFrame({ width: 200, height: 150 }, THUMB_FRAME)).toEqual({ width: 200, height: 150 })
  })

  it('handles square image in landscape frame', () => {
    const result = fitInFrame({ width: 2000, height: 2000 }, MAIN_FRAME)
    expect(result.width).toBe(900)
    expect(result.height).toBe(900)
  })

  it('handles square image fitting in frame', () => {
    expect(fitInFrame({ width: 500, height: 500 }, MAIN_FRAME)).toEqual({ width: 500, height: 500 })
  })

  it('works with thumbnail frame', () => {
    const result = fitInFrame({ width: 1200, height: 900 }, THUMB_FRAME)
    expect(result.width).toBe(400)
    expect(result.height).toBe(300)
  })

  it('rounds to nearest integer', () => {
    const result = fitInFrame({ width: 1001, height: 900 }, MAIN_FRAME)
    expect(Number.isInteger(result.width)).toBe(true)
    expect(Number.isInteger(result.height)).toBe(true)
  })

  it('returns minimum 1px for zero dimensions', () => {
    expect(fitInFrame({ width: 0, height: 0 }, MAIN_FRAME)).toEqual({ width: 1, height: 1 })
  })

  it('returns minimum 1px for negative dimensions', () => {
    expect(fitInFrame({ width: -100, height: -200 }, MAIN_FRAME)).toEqual({ width: 1, height: 1 })
  })

  it('handles 1px image without upscaling', () => {
    expect(fitInFrame({ width: 1, height: 1 }, MAIN_FRAME)).toEqual({ width: 1, height: 1 })
  })

  it('handles image with one dimension larger and one smaller', () => {
    const result = fitInFrame({ width: 1500, height: 400 }, MAIN_FRAME)
    expect(result.width).toBe(1200)
    expect(result.height).toBe(320)
  })

  it('maintains aspect ratio within 1px tolerance', () => {
    const src = { width: 1920, height: 1080 }
    const result = fitInFrame(src, MAIN_FRAME)
    const originalRatio = src.width / src.height
    const resultRatio = result.width / result.height
    expect(Math.abs(originalRatio - resultRatio)).toBeLessThan(0.01)
  })
})
