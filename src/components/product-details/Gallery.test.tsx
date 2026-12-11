// @vitest-environment jsdom
import { fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { ListingImage } from '../../types/listing'
import { Gallery } from './Gallery'

function img(id: string, url: string): ListingImage {
  return { id, path: `p/${id}.webp`, thumbPath: `p/${id}_thumb.webp`, url, thumbUrl: url, width: 640, height: 800 }
}

const IMAGES = [img('a', '/a.webp'), img('b', '/b.webp'), img('c', '/c.webp')]
const TITLE = 'Wełniany płaszcz'

const gallery = () => screen.getByRole('region', { name: 'Galeria zdjęć' })
const mainImage = () => within(gallery()).getAllByRole('img')[0]
const thumb = (n: number) => screen.getByRole('button', { name: `Pokaż zdjęcie ${n} z 3` })

describe('Gallery', () => {
  describe('with one photo', () => {
    it('shows only the photo, without controls', () => {
      render(<Gallery images={[img('a', '/a.webp')]} title={TITLE} />)

      expect(mainImage()).toHaveAttribute('src', '/a.webp')
      expect(mainImage()).toHaveAccessibleName(TITLE)
      expect(within(gallery()).queryByRole('button')).not.toBeInTheDocument()
      expect(within(gallery()).queryByRole('status')).not.toBeInTheDocument()
    })
  })

  describe('with several photos', () => {
    it('starts with the first photo and describes its position', () => {
      render(<Gallery images={IMAGES} title={TITLE} />)

      expect(mainImage()).toHaveAttribute('src', '/a.webp')
      expect(mainImage()).toHaveAccessibleName(`${TITLE} - zdjęcie 1 z 3`)
      expect(within(gallery()).getByRole('status')).toHaveTextContent('Zdjęcie 1 z 3')
      expect(thumb(1)).toHaveAttribute('aria-current', 'true')
      expect(thumb(2)).not.toHaveAttribute('aria-current')
    })

    it('loads the first photo eagerly', () => {
      render(<Gallery images={IMAGES} title={TITLE} />)

      expect(mainImage()).not.toHaveAttribute('loading', 'lazy')
      expect(mainImage()).toHaveAttribute('width', '640')
      expect(mainImage()).toHaveAttribute('height', '800')
    })

    it('shows the photo of a clicked thumbnail', () => {
      render(<Gallery images={IMAGES} title={TITLE} />)

      fireEvent.click(thumb(3))

      expect(mainImage()).toHaveAttribute('src', '/c.webp')
      expect(thumb(3)).toHaveAttribute('aria-current', 'true')
      expect(within(gallery()).getByRole('status')).toHaveTextContent('Zdjęcie 3 z 3')
    })

    it('moves with the arrow buttons and wraps around', () => {
      render(<Gallery images={IMAGES} title={TITLE} />)
      const next = screen.getByRole('button', { name: 'Następne zdjęcie' })
      const previous = screen.getByRole('button', { name: 'Poprzednie zdjęcie' })

      fireEvent.click(next)
      expect(mainImage()).toHaveAttribute('src', '/b.webp')

      fireEvent.click(previous)
      fireEvent.click(previous)
      expect(mainImage()).toHaveAttribute('src', '/c.webp')

      fireEvent.click(next)
      expect(mainImage()).toHaveAttribute('src', '/a.webp')
    })

    it('moves with the ← and → keys inside the gallery', () => {
      render(<Gallery images={IMAGES} title={TITLE} />)

      fireEvent.keyDown(thumb(1), { key: 'ArrowRight' })
      expect(mainImage()).toHaveAttribute('src', '/b.webp')

      fireEvent.keyDown(thumb(1), { key: 'ArrowLeft' })
      fireEvent.keyDown(thumb(1), { key: 'ArrowLeft' })
      expect(mainImage()).toHaveAttribute('src', '/c.webp')

      fireEvent.keyDown(thumb(1), { key: 'Enter' })
      expect(mainImage()).toHaveAttribute('src', '/c.webp')
    })

    it('gives thumbnails decorative images (the button names them)', () => {
      render(<Gallery images={IMAGES} title={TITLE} />)

      expect(within(thumb(2)).getByRole('presentation', { hidden: true })).toHaveAttribute('alt', '')
    })
  })

  it('shows an overlay such as a "sold" badge', () => {
    render(<Gallery images={IMAGES} title={TITLE} overlay={<span>Sprzedane</span>} />)

    expect(within(gallery()).getByText('Sprzedane')).toBeInTheDocument()
  })
})
