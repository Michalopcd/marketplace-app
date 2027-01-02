/**
 * Everything that needs the Firestore library, in one place, so it is downloaded together and
 * once (Issue #84). Only `firestoreLoader.ts` may import this folder, and only with `import()`:
 * an ordinary import would put Firestore back into the code loaded on start.
 */
export * as listings from './listings'
export * as listingPages from './listingPages'
export * as favorites from './favorites'
export * as pictures from './pictures'
export * as users from './users'
