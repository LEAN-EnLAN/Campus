import { realpathSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { fileURLToPath, URL } from 'node:url'

import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

// macOS hands out a temp folder behind a symlink (/var → /private/var). The vault
// refuses paths that resolve elsewhere, so tests must start from the real one.
process.env.TMPDIR = realpathSync(tmpdir())

// Node 25+ defines its own `localStorage`, undefined without a backing file, and it
// hides jsdom's. Older Nodes do not know the flag, so it is only passed where needed.
const execArgv = process.allowedNodeEnvironmentFlags.has('--no-experimental-webstorage')
  ? ['--no-experimental-webstorage']
  : []

export default defineConfig({
  plugins: [react()],
  define: { __CAMPUS_TESTER__: false },
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  test: {
    globals: true,
    poolOptions: { forks: { execArgv }, threads: { execArgv } },
    environment: 'jsdom',
    // Windows filesystem/React tests do real IO and browser-like updates.
    // Spawning dozens of jsdom workers there causes incidental 5s timeouts
    // under load without changing product behaviour or security assertions.
    maxWorkers: process.platform === 'win32' ? 2 : undefined,
    setupFiles: ['./tests/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}', 'tests/unit/**/*.test.{ts,tsx}'],
    css: false,
    // Hermetic: `src/lib/supabase.ts` throws at import time without these, which
    // made any test that reaches it fail on a fresh clone (no `.env`). The
    // client is never called, so any well-formed values do.
    env: {
      VITE_SUPABASE_URL: 'http://127.0.0.1:54321',
      VITE_SUPABASE_ANON_KEY: 'test-anon-key',
    },
  },
})
