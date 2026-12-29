// firebase.json and firebase.local.json describe the emulators only: their Firestore rules accept
// photos from 127.0.0.1. Production has its own file (Issue #84), so a deploy without it stops here.
console.error('[deploy] Odmowa: ten plik konfiguruje tylko emulatory. Wdrożenie: --config firebase.production.json (docs/SETUP.md).')
// Not 1: on Windows the CLI's cross-spawn then reports a misleading "ENOENT" crash.
process.exitCode = 2
