/**
 * Where the browser finds parts of the app's code (Issue #84). The Vite dev server gives every
 * source file its own address; a build joins them into hashed files in /assets/. The tests that
 * hold, break or watch a download take the address from here and expect the same of both.
 * `playwright.build.config.ts` sets E2E_BUILD. A wrong address fails the tests that wait for it.
 */
const built = process.env.E2E_BUILD === '1'

/** The Firestore services, downloaded after the first render. */
export const FIRESTORE_CODE = built ? /\/assets\/firestore-[^/]*\.js/ : /\/src\/services\/firestore\/index\.ts/

/** A library the code above imports: Safari does not download it again without a reload. */
export const FIRESTORE_LIBRARY = built ? /\/assets\/re2js-[^/]*\.js/ : /\/deps\/firebase_firestore\.js/

/** Pages loaded on demand. */
export const PROFILE_CODE = built ? /\/assets\/Profile-[^/]*\.js/ : /\/src\/pages\/Profile\.tsx/
export const MARKETPLACE_CODE = built ? /\/assets\/Marketplace-[^/]*\.js/ : /\/src\/pages\/Marketplace\.tsx/

/** Firefox's own warning about a cut download of the Firestore code; see console.ts. */
export const FIRESTORE_CODE_CUT = built
  ? /^\[JavaScript Warning: "Loading failed for the module with source .*\/assets\/(firestore|re2js)-/
  : /^\[JavaScript Warning: "Loading failed for the module with source .*\{file: "[^"]*\/src\/services\/(firestore\/|firestoreLoader)/
