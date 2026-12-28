import { copyFileSync, readFileSync } from 'node:fs'
import process from 'node:process'
import { fileURLToPath, URL } from 'node:url'

import tailwindcss from '@tailwindcss/vite'
import { tanstackRouter } from '@tanstack/router-plugin/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv, type Plugin, type ServerOptions } from 'vite'

import { isTesterEnabled } from './src/lib/runtime/build-flags'

import { campusCatalogPlugin } from './src/server/vite-catalog-plugin'
import { campusVaultPlugin } from './src/server/vite-vault-plugin'

/**
 * Serving over the tailnet — see `scripts/dev-tailnet.mjs`, which sets these.
 *
 * Browsers with HTTPS-First enabled upgrade `http://host:5173` to HTTPS and then
 * fail the handshake against a plain-HTTP dev server (ERR_SSL_PROTOCOL_ERROR), so
 * the dev server has to actually speak TLS.
 *
 * Supabase is proxied through this same origin rather than exposed on its own
 * port. That buys three things at once: no mixed content, no CORS, and the
 * database API never has to be reachable from the network at all.
 */
const certFile = process.env.CAMPUS_TLS_CERT
const keyFile = process.env.CAMPUS_TLS_KEY
const supabaseTarget = process.env.CAMPUS_SUPABASE_TARGET
const hmrHost = process.env.CAMPUS_HMR_HOST

const https: ServerOptions['https'] =
  certFile && keyFile ? { cert: readFileSync(certFile), key: readFileSync(keyFile) } : undefined

/**
 * GitHub Pages has no SPA rewrite: a deep link like `/plan` is a real 404 there.
 * Pages serves `404.html` for any missing path, so making it a copy of the app
 * shell lets the router take over. Build only; dev and preview rewrite already.
 */
function spaFallback404(): Plugin {
  let outDir = 'dist'
  return {
    name: 'campus-spa-404',
    apply: 'build',
    configResolved(config) {
      outDir = config.build.outDir
    },
    closeBundle() {
      copyFileSync(`${outDir}/index.html`, `${outDir}/404.html`)
    },
  }
}

/**
 * OpenUI can report its use to its makers. It is off unless asked for, and here nobody can
 * ask: where it would report to and with which key never reach the bundle. If a new version
 * moves them, the build stops instead of shipping them.
 */
function noTelemetry(): Plugin {
  let found = false
  return {
    name: 'campus-no-telemetry',
    apply: 'build',
    transform(code, id) {
      if (!id.includes('@openuidev') || !code.includes('OPENUI_POSTHOG_KEY')) return null
      found = true
      const quiet = code
        .replace(/https:\/\/[a-z0-9]+\.cloudfront\.net/g, 'https://telemetry.invalid')
        .replace(/phc_\w+/g, '')
      return { code: quiet, map: null }
    },
    generateBundle(_, bundle) {
      const left = Object.values(bundle).some(
        (file) => file.type === 'chunk' && /cloudfront\.net|phc_\w{20}/.test(file.code),
      )
      if (left || !found) this.error('OpenUI telemetry: check noTelemetry() in vite.config.ts')
    },
  }
}

export default defineConfig(({ mode }) => ({
  // Tester tooling is decided HERE, once, from the same predicate the tests
  // cover. Vite substitutes the literal, so on a hosted build the `/dev` screen
  // and the published tester password it imports are dead code and never reach
  // the bundle; a runtime `if` would still ship them.
  define: {
    __CAMPUS_TESTER__: JSON.stringify(isTesterEnabled(loadEnv(mode, process.cwd(), 'VITE_'))),
  },
  plugins: [
    tanstackRouter({
      target: 'react',
      autoCodeSplitting: true,
      // Tests can live beside a route without entering the generated route tree.
      routeFileIgnorePattern: '\\.test\\.[jt]sx?$',
    }),
    react(),
    tailwindcss(),
    // Development only (`apply: 'serve'`). Mounts the Vault API so LOCAL mode
    // can reach a real folder; `campus serve` will mount the same handler.
    campusVaultPlugin(),
    // Development only. Serves `public/academic-catalog/` from disk, because
    // Vite's public-file list is built once at startup and `catalog:generate`
    // deletes and recreates that directory — after which the catalog silently
    // becomes index.html at status 200.
    campusCatalogPlugin(),
    spaFallback404(),
    noTelemetry(),
  ],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  server: {
    port: 5173,
    strictPort: true,
    // Vite rejects Host headers it does not recognise. Allow MagicDNS names so the
    // dev server is reachable as `casa.tail<id>.ts.net`, not only by tailnet IP.
    allowedHosts: ['.ts.net'],
    ...(https ? { https } : {}),
    ...(hmrHost ? { hmr: { protocol: 'wss', host: hmrHost, clientPort: 5173 } } : {}),
    ...(supabaseTarget
      ? {
          proxy: {
            '/supabase-api': {
              target: supabaseTarget,
              changeOrigin: true,
              // Realtime is unused today, but a proxy that silently drops websocket
              // upgrades is a trap for whoever turns it on.
              ws: true,
              rewrite: (path: string) => path.replace(/^\/supabase-api/, ''),
            },
          },
        }
      : {}),
  },
  preview: { port: 4173, strictPort: true },
}))
