import { nanoid } from '@reduxjs/toolkit'

/** How long a list still listens after its page was left. */
export const KEEP_LISTENING_MS = 5 * 60_000

/** The most lists listening without a page; fewer than the results the store keeps. */
export const MAX_UNUSED_LISTENERS = 2

interface KeptListener {
  /** Goes with every answer, so the store can tell it from the answers of a replaced listener. */
  id: string
  users: number
  timer: ReturnType<typeof setTimeout> | undefined
  stop: () => void
}

/**
 * Live listeners that outlive their page for a while (Issue #84). A new listener reads the whole
 * first page again; one that never stopped reads only what changes, and its results stay current.
 * So Back shows the list at once, up to date and without reading it again.
 */
export class KeptListeners {
  /** The most recently released last. */
  private readonly listeners = new Map<string, KeptListener>()

  /**
   * Uses the listener of `key`, started first if there is none. Each listener needs its own
   * `start`, which returns the function that stops it.
   *
   * @returns Ends this use; the listener stops later, unless it is used again.
   */
  use(key: string, start: (id: string) => () => void): () => void {
    let listener = this.listeners.get(key)
    if (!listener) {
      listener = { id: nanoid(), users: 0, timer: undefined, stop: () => {} }
      this.listeners.set(key, listener)
      listener.stop = start(listener.id)
    }
    const used = listener
    clearTimeout(used.timer)
    used.users += 1
    return () => this.release(key, used)
  }

  /** Stops the listener of `key` now, so the next use starts a new one. */
  drop(key: string): void {
    const listener = this.listeners.get(key)
    if (!listener) return
    this.listeners.delete(key)
    clearTimeout(listener.timer)
    listener.stop()
  }

  private release(key: string, listener: KeptListener): void {
    listener.users -= 1
    if (listener.users > 0 || this.listeners.get(key) !== listener) return
    listener.timer = setTimeout(() => this.drop(key), KEEP_LISTENING_MS)
    this.listeners.delete(key)
    this.listeners.set(key, listener)
    // After this change of page: the next one may use the oldest of them again.
    queueMicrotask(() => this.stopExtra())
  }

  private stopExtra(): void {
    const unused = [...this.listeners].filter(([, { users }]) => users === 0)
    for (const [old] of unused.slice(0, -MAX_UNUSED_LISTENERS)) this.drop(old)
  }
}

const byOwner = new WeakMap<object, KeptListeners>()

/** The kept listeners of one store: the store holds their results. */
export function keptListenersOf(owner: object): KeptListeners {
  let kept = byOwner.get(owner)
  if (!kept) byOwner.set(owner, (kept = new KeptListeners()))
  return kept
}
