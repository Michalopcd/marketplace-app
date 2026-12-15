import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/rules/**/*.test.ts', 'tests/integration/**/*.test.ts'],
    testTimeout: 30_000,
    hookTimeout: 30_000,
    // One file at a time (Issue #50): the Storage Emulator holds a single ruleset, and while
    // `initializeTestEnvironment` replaces it (tests/rules/storage.test.ts) every Storage
    // request, admin ones included, gets 403 "no loaded ruleset". Running files in
    // parallel let the integration tests hit that window.
    fileParallelism: false,
  },
})
