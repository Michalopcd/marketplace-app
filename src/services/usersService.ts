import { mockUsers } from '../data/mockUsers'
import type { PublicUser, UserId } from '../types/user'
import { toPublicUser } from '../utils/user'
import { MOCK_LATENCY_MS } from './listingsService'

/**
 * Mock data source for sellers (until Firebase, Sprint 3–5). Same async contract
 * as the future Firestore read of `/users/{id}`. Only public data leaves this
 * module: the e-mail is stripped by `toPublicUser()` (CLAUDE.md → PublicUser).
 */
function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

export async function getPublicUser(
  userId: UserId,
  latencyMs: number = MOCK_LATENCY_MS,
): Promise<PublicUser | null> {
  await wait(latencyMs)
  const user = mockUsers.find((candidate) => candidate.id === userId)
  return user ? toPublicUser(user) : null
}
