import react, { reactCompilerPreset } from '@vitejs/plugin-react'
import babel from '@rolldown/plugin-babel'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vitest/config'
import { TEST_ENV } from './vitest.env.ts'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    babel({ presets: [reactCompilerPreset()] }),
    tailwindcss(),
  ],
  build: {
    rolldownOptions: {
      output: {
        // Firestore is loaded after the first render (Issue #84, firestoreLoader.ts). Its regex
        // library has a file of its own, so no chunk comes near Vite's 500 kB warning (#83).
        // Do not add a group for Firestore: it would also take the Firebase code that Auth
        // shares with it, and the start would load it all (npm run check:start-js).
        codeSplitting: {
          groups: [
            { name: 're2js', test: /node_modules[\\/]re2js[\\/]/ },
          ],
        },
      },
    },
  },
  test: {
    // Never the real project, whatever .env.local or .env.production contains (Issue #84).
    env: TEST_ENV,
    // Pure logic tests run in Node; component tests opt in with `// @vitest-environment jsdom`.
    environment: 'node',
    // Playwright E2E files live in e2e/ – keep them out of Vitest (Issue #15).
    exclude: ['e2e/**', 'tests/rules/**', 'tests/integration/**', 'node_modules/**'],
    setupFiles: ['./src/test/setup.ts'],
    css: false,
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{ts,tsx}'],
      exclude: ['src/**/*.test.{ts,tsx}', 'src/test/**', 'src/main.tsx', 'src/types/**'],
      // skipFull: false – keep fully covered files (e.g. src/redux) visible in the console table.
      reporter: [['text', { skipFull: false }], 'html'],
      // Issues #5 and #81: Redux, utils and the validation schemas must stay above 80% on every metric.
      thresholds: {
        'src/redux/**': { lines: 85, functions: 85, branches: 85, statements: 85 },
        'src/utils/**': { lines: 85, functions: 85, branches: 85, statements: 85 },
        'src/utils/*Schema*.ts': {
          perFile: true,
          lines: 85,
          functions: 85,
          branches: 85,
          statements: 85,
        },
        // Issue #10: search, filter, sort and URL-sync logic must stay above 90%.
        'src/{utils/listingFilters*,hooks/useListingFilters,hooks/useMarketplaceListings}.ts': {
          perFile: true,
          lines: 90,
          functions: 90,
          branches: 90,
          statements: 90,
        },
      },
    },
  },
})
