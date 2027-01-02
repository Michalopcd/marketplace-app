// @vitest-environment jsdom
import { act, render, screen, waitFor } from '@testing-library/react'
import { StrictMode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Avatar } from '../components/profile/Avatar'
import { SellerCard } from '../components/product-details/SellerCard'

const holdPicture = vi.fn<(src: string) => { url: Promise<string | null>; release: () => void }>()
vi.mock('../services/pictureService', () => ({ holdPicture: (src: string) => holdPicture(src) }))

const A = 'firestore:users/a/avatar/photo?v=1'
const B = 'firestore:users/b/avatar/photo?v=1'
const release = vi.fn()
const image = () => document.querySelector('img')

beforeEach(() => {
  vi.clearAllMocks()
  holdPicture.mockImplementation((src) => ({ url: Promise.resolve(`blob:${src}`), release: () => release(src) }))
})

describe('usePicture, through the components that show profile photos', () => {
  it('shows a photo from Firestore and lets it go on leave', async () => {
    const { unmount } = render(<Avatar name="Anna" url={A} />)
    expect(screen.queryByText('A')).not.toBeInTheDocument()
    await waitFor(() => expect(image()).toHaveAttribute('src', `blob:${A}`))
    expect(release).not.toHaveBeenCalled()
    unmount()
    expect(release).toHaveBeenCalledExactlyOnceWith(A)
  })

  it('asks for nothing without a photo, for a local preview or an ordinary address', () => {
    render(<><Avatar name="A" url={null} /><Avatar name="B" url="blob:preview" /><Avatar name="C" url="https://img/c.webp" /></>)
    expect(holdPicture).not.toHaveBeenCalled()
    expect(image()).toHaveAttribute('src', 'blob:preview')
  })

  it('never shows the previous account’s photo, also when it arrives late', async () => {
    let finishA: (url: string) => void = () => {}
    holdPicture.mockImplementationOnce((src) => ({ url: new Promise((r) => (finishA = r)), release: () => release(src) }))
    const { rerender } = render(<Avatar name="Anna" url={A} />)
    rerender(<Avatar name="Bartek" url={B} />)
    expect(release).toHaveBeenCalledExactlyOnceWith(A)
    await act(async () => finishA('blob:late'))
    expect(image()).toHaveAttribute('src', `blob:${B}`)

    rerender(<Avatar name="Gość" url={undefined} />)
    expect(image()).toBeNull()
    expect(release).toHaveBeenCalledTimes(2)
  })

  it('shows the initial offline and the photo once the connection is back', async () => {
    holdPicture.mockImplementationOnce(() => ({ url: Promise.reject(new Error('offline')), release }))
    render(<Avatar name="Anna" url={A} />)
    expect(await screen.findByText('A')).toBeInTheDocument()
    act(() => void window.dispatchEvent(new Event('online')))
    await waitFor(() => expect(image()).toHaveAttribute('src', `blob:${A}`))
    act(() => void window.dispatchEvent(new Event('online')))
    expect(holdPicture).toHaveBeenCalledTimes(2)
  })

  it('shows the initial when the photo does not exist', async () => {
    holdPicture.mockReturnValue({ url: Promise.resolve(null), release })
    render(<Avatar name="Anna" url={A} />)
    expect(await screen.findByText('A')).toBeInTheDocument()
  })

  it('releases everything it held in StrictMode', async () => {
    const { unmount } = render(<StrictMode><Avatar name="Anna" url={A} /></StrictMode>)
    await waitFor(() => expect(image()).not.toBeNull())
    unmount()
    expect(release).toHaveBeenCalledTimes(holdPicture.mock.calls.length)
  })

  it('the seller card shows the photo, and initials only when there is none', async () => {
    const seller = { id: 'a', name: 'Anna Nowak', avatarUrl: A, bio: '', createdAt: '2025-03-12T09:15:00.000Z', updatedAt: '2025-03-12T09:15:00.000Z' }
    const { unmount } = render(<SellerCard seller={seller} isLoading={false} error={null} />)
    expect(screen.queryByText('AN')).not.toBeInTheDocument()
    await waitFor(() => expect(image()).toHaveAttribute('src', `blob:${A}`))
    unmount()
    holdPicture.mockReturnValue({ url: Promise.reject(new Error('offline')), release })
    render(<SellerCard seller={seller} isLoading={false} error={null} />)
    expect(await screen.findByText('AN')).toBeInTheDocument()
  })
})
