// Shoots the film on the landing: the built demo, stepped frame by frame.
//
//   node scripts/film/shoot.mjs <dist> <width> <height> <out dir> [from] [to] [fps] [subframes] [scale]
//   swiftc -O scripts/film/encode.swift -o <encode> && <encode> <out dir> film.mp4 60 6500000
//
// The wide film is 960×540 at a scale of 2.6666666666666665 (2560×1440) and the tall one
// 384×480 at 2.8125 (1080×1350), both at 60 fps with 4 subframes. For a draft of all of it
// in seconds: 12 fps, 1 subframe, scale 1. In the script, a shot says what part of the page
// it shows and the window takes that size: nothing in it is cut by the picture. The whole
// film takes minutes: run stretches of it (from, to, in seconds) side by side into
// the same directory. The page is answered from disk; there is no server to leave running.
import { existsSync, mkdirSync, readFileSync, statSync } from 'node:fs'
import { extname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { chromium } from '@playwright/test'

const here = fileURLToPath(new URL('.', import.meta.url))
const [dist, width, height, out, from = '0', to = '99', rate = '60', subs = '4', scale = '2'] =
  process.argv.slice(2)
if (!out) {
  console.error(
    'shoot.mjs <dist> <width> <height> <out dir> [from] [to] [fps] [subframes] [scale]',
  )
  process.exit(2)
}
const root = resolve(dist)
const fps = Number(rate)
const sub = Number(subs)
mkdirSync(out, { recursive: true })

const ORIGIN = 'http://localhost:5199'
const TYPES = {
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.html': 'text/html',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
  '.woff2': 'font/woff2',
}

const browser = await chromium.launch({
  args: ['--force-color-profile=srgb', `--force-device-scale-factor=${scale}`],
})
const context = await browser.newContext({
  viewport: { width: Number(width), height: Number(height) },
  deviceScaleFactor: Number(scale),
  colorScheme: 'dark',
  locale: 'es-AR',
})
const page = await context.newPage()
page.on('pageerror', (error) => console.error('page error:', error.message))
// A view transition runs on the browser's own clock, which this film does not follow.
await context.addInitScript(() => {
  delete Document.prototype.startViewTransition
})
await context.route(/.*/, (route) => {
  const url = new URL(route.request().url())
  if (url.protocol === 'data:' || url.protocol === 'blob:') return route.continue()
  if (url.origin !== ORIGIN) return route.abort()
  let file
  if (url.pathname.startsWith('/__film'))
    file = join(here, url.pathname.slice(8) || 'film.html')
  else {
    file = join(root, decodeURIComponent(url.pathname))
    if (!existsSync(file) || statSync(file).isDirectory()) file = join(root, 'index.html')
  }
  return route.fulfill({
    body: readFileSync(file),
    contentType: TYPES[extname(file)] ?? 'application/octet-stream',
  })
})

const real = (ms) => new Promise((done) => setTimeout(done, ms))
const app = () =>
  page.frames().find((frame) => frame !== page.mainFrame() && frame.url().startsWith(ORIGIN))
async function until(check, arg) {
  for (let i = 0; i < 400; i++) {
    const ready = await app()
      ?.evaluate(check, arg)
      .catch(() => false)
    if (ready) return
    await page.clock.runFor(20)
    await real(15)
  }
  throw new Error(`the demo never got to: ${check}`)
}

await page.clock.install({ time: new Date('2026-11-03T19:40:00-03:00') })
await page.goto(`${ORIGIN}/__film/`)
await until(() => !!document.querySelector('.ask textarea, .ask input'))
// The bar that says this is the demo.
await app().evaluate(() => {
  for (const button of document.querySelectorAll('button')) {
    const name = button.getAttribute('aria-label') ?? ''
    if (/cerrar|ocultar/i.test(name) && button.getBoundingClientRect().y < 40) button.click()
  }
})
// The app as a person has it with the side bar put away; on the narrow film, without the
// phone's own bars, which the window already stands for.
await app().evaluate(() => {
  document.querySelector('button[aria-label="Ocultar la barra lateral"]')?.click()
  const style = document.createElement('style')
  style.textContent = `
    html { scrollbar-width: none; overflow-anchor: none; }
    .hoy { padding-top: 0 !important; }
    .phone-top, .phone-tabs, .rail-toggle, [aria-label="Agregar entrega"] { display: none !important; }
    .tree-bar { bottom: 1rem !important; }
  `
  document.head.append(style)
})
await page.evaluate(() => {
  window.FILM_DATE = '24/11'
})
await page.addScriptTag({ url: '/__film/script.js' })
await page.evaluate(() =>
  Promise.all([...document.images].map((image) => image.decode().catch(() => undefined))),
)
await page.clock.runFor(1500)
await real(300)

const { end, blurred, actions } = await page.evaluate(() => ({
  end: window.END,
  blurred: window.BLUR,
  actions: window.actions.map((action) => ({
    t: action.t,
    go: action.f.go,
    rate: action.f.rate,
  })),
}))

async function go(path) {
  await app().evaluate((href) => document.querySelector(`a[href="${href}"]`).click(), path)
  await until(
    (href) =>
      location.pathname === href &&
      !!document.querySelector(href === '/plan' ? '.tree-map li' : '.hoy-orb .art-orb'),
    path,
  )
  await page.clock.runFor(1200)
  await real(120)
}

/** Holds every CSS animation at the film's own time, then moves the camera. */
function step([t, dt, now]) {
  const held = (window.held ??= new WeakMap())
  for (const doc of [document, document.querySelector('#app').contentDocument]) {
    for (const animation of doc.getAnimations()) {
      if (!held.has(animation)) {
        held.set(animation, now)
        animation.pause()
      }
      const end = animation.effect?.getComputedTiming().endTime ?? 0
      const at = now - held.get(animation)
      if (at >= end && Number.isFinite(end)) animation.finish()
      else animation.currentTime = at
    }
  }
  window.stepFilm(t, dt)
}

const dt = 1 / fps / sub
const last = Math.min(Math.round(end * fps), Math.ceil(Number(to) * fps))
let next = 0
let speed = 1
let now = 0
for (let frame = 0; frame < last; frame++) {
  for (let part = 0; part < sub; part++) {
    const t = (frame + part / sub) / fps
    while (next < actions.length && actions[next].t <= t + 1e-9) {
      const action = actions[next]
      if (action.go) await go(action.go)
      else if (action.rate) speed = action.rate
      else await page.evaluate((i) => window.actions[i].f(), next)
      next++
    }
    const before = now
    now += dt * 1000
    if (speed > 1) await page.clock.fastForward(dt * 1000 * speed)
    await page.clock.runFor(Math.max(1, Math.round(now) - Math.round(before)))
    await page.evaluate(step, [t, dt, now])
    const shown = t >= Number(from) && t < Number(to)
    if (shown && (part === 0 || blurred.some(([a, b]) => t >= a && t < b))) {
      const name = `f${String(frame).padStart(5, '0')}_${part}.jpg`
      await page.screenshot({ path: join(out, name), type: 'jpeg', quality: 98 })
    }
  }
}
await browser.close()
