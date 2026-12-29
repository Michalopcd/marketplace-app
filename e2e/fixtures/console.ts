import type { ConsoleMessage, Page } from '@playwright/test'

/**
 * What a page writes to the console (Issues #26 and #83).
 *
 * Leaving a page cuts its open requests. Chromium does that silently; Firefox and
 * WebKit report the Firestore requests of the page being left (and a font or the Firestore
 * code still loading, Issue #84) as failed. Those messages, and only those, are skipped in these two engines, and only
 * from the moment the page is left until the next document starts. The same message on
 * a page in use is still reported, and so is anything else at any time.
 */
const LEAVING = '__e2e:leaving'
const STARTED = '__e2e:started'

const CUT_BY_LEAVING = [
  /google\.firestore\.v1\.Firestore\/(Listen|Write)\/channel/,
  /\/databases\/\(default\)\/documents:batchGet\?.* due to access control checks/,
  /@firebase\/firestore: .*(Could not reach Cloud Firestore backend|WebChannelConnection RPC|RestConnection RPC)/,
  /downloadable font: download failed/,
  /^\[JavaScript Warning: "Loading failed for the module with source .*\{file: "[^"]*\/src\/services\/(firestore\/|firestoreLoader)/,
]

type Level = 'error' | 'warning'

/** Collects console messages of the given levels and uncaught errors from now on. */
export async function watchConsole(page: Page, levels: readonly Level[]): Promise<string[]> {
  const problems: string[] = []
  const cutsAreReported = page.context().browser()?.browserType().name() !== 'chromium'
  let leaving = false

  if (cutsAreReported) {
    // The page itself marks both moments, so they come in order with its messages.
    await page.addInitScript(
      ([started, left]) => {
        if (window !== window.top) return
        console.debug(started)
        addEventListener('beforeunload', () => console.debug(left))
      },
      [STARTED, LEAVING] as const,
    )
  }

  const report = (text: string) => {
    if (leaving && CUT_BY_LEAVING.some((pattern) => pattern.test(text))) return
    problems.push(text)
  }

  page.on('console', (message: ConsoleMessage) => {
    if (message.text() === LEAVING) leaving = true
    else if (message.text() === STARTED) leaving = false
    const type = message.type()
    if (!levels.some((level) => level === type)) return
    // "Failed to load resource" carries no URL in its text; the location has it.
    const { url } = message.location()
    report(url ? `${message.text()} (${url})` : message.text())
  })
  page.on('pageerror', (error) => report(error.message))
  return problems
}
