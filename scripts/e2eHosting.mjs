// The Hosting emulator's configuration for the E2E tests of the built app (Issue #84). Pure.

/** The port of the E2E app; the same as in playwright.config.ts. */
export const E2E_PORT = 5174

/**
 * Hosting exactly as in production, except for the folder. Without rules and with the deploy
 * always refused, so this file cannot publish the test build. Own hub and logging ports: the
 * other emulators run at the same time.
 */
export function toE2eHosting({ hosting }) {
  return {
    hosting: { ...hosting, public: 'dist', predeploy: 'node ../scripts/refuse-deploy.mjs' },
    emulators: {
      hosting: { host: '127.0.0.1', port: E2E_PORT },
      hub: { host: '127.0.0.1', port: 4411 },
      logging: { host: '127.0.0.1', port: 4511 },
      ui: { enabled: false },
      singleProjectMode: true,
    },
  }
}
