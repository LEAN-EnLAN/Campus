#!/usr/bin/env node
/**
 * RUNTIME verification of the desktop app on macOS, inside the real WKWebView.
 *
 *   node desktop/scripts/first-launch-macos.mjs [--exe <debug binary>] [--out <dir>]
 *
 * The twin of first-launch.mjs. WKWebView has no DevTools port, so a DEBUG build
 * runs a script in its own page (see `mod qa` in src/main.rs) and reports back
 * through the campus:// protocol. A QA "home" is the only allowed root and the
 * WebKit data store is a fresh one: the student's real
 * folders and settings are never touched.
 */
import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const argv = process.argv.slice(2)
const opt = (name, fallback) => {
  const i = argv.indexOf(name)
  return i >= 0 ? argv[i + 1] : fallback
}
const EXE = resolve(opt('--exe', 'desktop/target/debug/campus'))
const OUT = resolve(opt('--out', mkdtempSync(join(tmpdir(), 'campus-mac-qa-'))))
const HOME = join(OUT, 'home')
const REPORT = join(OUT, 'report.jsonl')
const SCRIPT = join(OUT, 'journey.js')
const VAULT = join(HOME, 'Documents', 'Campus')
const STORE = randomBytes(16).toString('hex')
mkdirSync(join(HOME, 'Documents'), { recursive: true })

/** Runs inside the page, after every load. Must not close over anything here. */
function journey(phase) {
  if (window.__campusQa) return
  window.__campusQa = true
  const send = (o) =>
    fetch('/__qa/report', { method: 'POST', body: JSON.stringify({ phase, ...o }) })
  const check = (name, ok, detail = '') =>
    send({ name, ok: Boolean(ok), detail: String(detail) })
  // With the screen locked WebKit stops frames and throttles timers in the page.
  // Messages still arrive, so the journey keeps time with those.
  const tick = () =>
    new Promise((r) => {
      const { port1, port2 } = new MessageChannel()
      port1.onmessage = () => r()
      port2.postMessage(0)
    })
  const sleep = async (ms) => {
    const end = performance.now() + ms
    while (performance.now() < end) await tick()
  }
  const realFrame = window.requestAnimationFrame.bind(window)
  window.requestAnimationFrame = (draw) => {
    if (!document.hidden) return realFrame(draw)
    void sleep(16).then(() => draw(performance.now()))
    return 0
  }
  const text = () => document.body.innerText
  const until = async (probe, ms = 12000) => {
    const end = Date.now() + ms
    while (Date.now() < end) {
      const hit = probe()
      if (hit) return hit
      await sleep(80)
    }
    return null
  }
  const clickable = (label) =>
    [...document.querySelectorAll('button, label, a, [role=radio]')]
      .filter((e) => e.offsetParent !== null && !e.disabled && e.innerText.includes(label))
      .sort((a, b) => a.innerText.length - b.innerText.length)[0]
  const press = async (label) => {
    const el = await until(() => clickable(label))
    if (!el) throw new Error(`no encontré «${label}» en: ${text().slice(0, 400)}`)
    el.click()
    await sleep(250)
  }
  const failed = []
  const realFetch = window.fetch
  window.fetch = async (...a) => {
    const r = await realFetch(...a)
    if (r.status >= 400) failed.push(`${r.status} ${r.url}`)
    return r
  }
  window.addEventListener('error', (e) => failed.push(`error: ${e.message}`))
  // The journey only makes synthetic events. A real one is somebody using the window,
  // and from there on nothing it reports can be trusted.
  for (const type of ['pointerdown', 'keydown'])
    window.addEventListener(
      type,
      (e) => {
        if (!e.isTrusted) return
        check(
          'nadie tocó la ventana durante la prueba',
          false,
          `${type} en ${location.pathname}`,
        )
      },
      { capture: true, once: true },
    )

  const run = async () => {
    if (phase === 'first' && sessionStorage.getItem('qa') !== 'reloaded') {
      check('la ventana carga desde campus://', location.protocol === 'campus:', location.href)
      check(
        'arranque ofrece modo local',
        await until(() => text().includes('En esta computadora')),
      )
      await press('Usar esta carpeta')
      check(
        'carpeta nueva pregunta cuándo se estudia',
        await until(() => text().includes('Vos estudiás. Campus organiza.')),
        location.pathname,
      )
      await press('Empezar')
      const box = await until(() => document.querySelector('.composer textarea'))
      const due = new Date(Date.now() + 20 * 86_400_000)
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(
        box,
        `500 ejercicios de Análisis para el ${due.getDate()}/${due.getMonth() + 1}`,
      )
      box.dispatchEvent(new Event('input', { bubbles: true }))
      await sleep(100)
      box.form.requestSubmit()
      await press('Crear plan')
      check(
        'una frase se vuelve un número por noche',
        await until(() =>
          /^\d+\s+ejercicios/.test(document.querySelector('#hoy-number')?.innerText),
        ),
        document.querySelector('#hoy-number')?.innerText.replace(/\s+/g, ' '),
      )
      const painted = () =>
        [...document.querySelectorAll('[data-glass="on"] > canvas')].filter((c) => {
          const at = [c.width >> 1, c.height >> 1, 1, 1]
          return c.width > 0 && c.getContext('2d').getImageData(...at).data[3] > 0
        }).length
      check(
        'el vidrio se dibuja con WebGL',
        // The side bar is one more where the window does not draw it.
        await until(() => painted() >= (window.__CAMPUS_NATIVE_RAIL__ ? 1 : 2), 4000),
        `${painted()} piezas pintadas`,
      )
      history.pushState({}, '', '/onboarding')
      dispatchEvent(new PopStateEvent('popstate'))
      await until(() => text().includes('Organicemos tu recorrido'))
      for (const l of [
        'Universidad Tecnológica Nacional',
        'Facultad Regional Rosario',
        'Ingeniería en Sistemas',
        'Plan 2023',
      ])
        await press(l)
      await press('Guardar y continuar')
      check(
        'la carrera queda guardada',
        await until(() => text().includes('Tu plan ya está en Campus')),
        location.pathname,
      )
      check('sin pedidos fallidos', failed.length === 0, failed.join(' | '))
      sessionStorage.setItem('qa', 'reloaded')
      // Off `/`: a deep route is the reload that once never finished.
      history.pushState({}, '', '/plan')
      location.reload()
      return
    }
    await until(() => document.querySelector('nav'))
    await sleep(600)
    const label =
      phase === 'first'
        ? 'recargar mantiene carpeta y carrera'
        : 'reabrir la app vuelve a la misma carpeta'
    check(
      label,
      !text().includes('Usar esta carpeta') &&
        (phase === 'second' ||
          (await until(() => document.querySelectorAll('[data-subject]').length > 30))),
      location.pathname,
    )
    if (phase === 'second')
      check(
        'el plan sigue ahí',
        await until(() => /ejercicios/.test(document.querySelector('#hoy-number')?.innerText)),
      )
    for (const [href, name] of [
      ['/today', 'Hoy'],
      ['/finales', 'Finales'],
      ['/plan', 'Carrera'],
      ['/courses', 'Materias'],
      ['/aprender', 'Aprender'],
      ['/calendar', 'Calendario'],
      ['/library', 'Material'],
      ['/vault', 'Notas'],
      ['/settings', 'Ajustes'],
    ]) {
      if (phase === 'first') break
      history.pushState({}, '', href)
      dispatchEvent(new PopStateEvent('popstate'))
      await until(() => document.querySelector('main')?.innerText.trim().length > 20, 5000)
      await sleep(250)
      const wide = document.documentElement.scrollWidth - innerWidth
      check(
        `pantalla ${name} se dibuja`,
        document.querySelector('main')?.innerText.trim().length > 20 && wide <= 1,
        `${location.pathname} desborde=${wide}`,
      )
    }
    if (phase === 'second') {
      document.dispatchEvent(
        new KeyboardEvent('keydown', { key: '4', metaKey: true, bubbles: true }),
      )
      check(
        '⌘4 va a Finales',
        (await until(() => location.pathname === '/finales', 3000)) &&
          (window.__CAMPUS_NATIVE_RAIL__ ||
            document.querySelector('.rail-link[aria-current="page"] kbd')?.textContent ===
              '⌘4'),
        location.pathname,
      )
      if (window.__CAMPUS_NATIVE_RAIL__) {
        const tap = (id) => fetch('/__qa/bar', { method: 'POST', body: id })
        check('la barra es de la ventana, no de la página', !document.querySelector('nav.rail'))
        await tap('/courses')
        check(
          'un botón de la barra cambia la página',
          await until(() => location.pathname === '/courses', 3000),
          location.pathname,
        )
        await tap('buscar')
        check(
          'Buscar abre el buscador',
          await until(() => document.querySelector('.palette'), 3000),
        )
        // Under a dialog the bar does not answer. The key may arrive before the focus does.
        const closed = await until(() => {
          if (!document.querySelector('.palette')) return true
          ;(document.activeElement ?? document).dispatchEvent(
            new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
          )
          return false
        }, 3000)
        check('Escape cierra el buscador', closed)
        await sleep(300)
        await tap('barra')
        check(
          'la barra se guarda',
          await until(() => document.querySelector('[data-rail="hidden"]'), 3000),
        )
        await sleep(300)
        // Put away, its own buttons do not answer: it comes back from the menu, which says this.
        window.dispatchEvent(new CustomEvent('campus:native', { detail: 'barra' }))
        check(
          'y vuelve con ⌘B',
          await until(() => document.querySelector('[data-rail="shown"]'), 3000),
        )
      }
    }
    if (phase === 'second') {
      // No title bar on a Mac: the page's top edge does its job.
      const before = innerWidth
      const edge = () =>
        document
          .querySelector('#contenido')
          .dispatchEvent(
            new MouseEvent('dblclick', { clientX: 700, clientY: 8, bubbles: true }),
          )
      edge()
      const grew = await until(() => innerWidth > before, 4000)
      check('doble clic arriba agranda la ventana', grew, `${before} → ${innerWidth}`)
      edge()
      await until(() => innerWidth === before, 4000)
    }
    if (phase === 'second')
      check('segunda apertura sin errores', failed.length === 0, failed.join(' | '))
  }
  run().catch((e) => check('recorrido completo', false, e.message))
}

const lines = () =>
  existsSync(REPORT)
    ? readFileSync(REPORT, 'utf8')
        .trim()
        .split('\n')
        .filter(Boolean)
        .map((l) => JSON.parse(l))
    : []

/** Phases that ran out of time: a step that never answered is a failure, not a gap. */
const cut = []
async function launch(phase, last) {
  const finished = seen(last)
  writeFileSync(SCRIPT, `(${journey})(${JSON.stringify(phase)})`)
  const child = spawn(EXE, [], {
    env: {
      ...process.env,
      CAMPUS_VAULT_ALLOWED_ROOTS: HOME,
      CAMPUS_QA_SCRIPT: SCRIPT,
      CAMPUS_QA_REPORT: REPORT,
      CAMPUS_QA_STORE: STORE,
      CAMPUS_STARTUP_TRACE: join(OUT, 'startup-trace.txt'),
    },
    stdio: ['ignore', 'ignore', 'inherit'],
  })
  const end = Date.now() + 45_000
  while (Date.now() < end && !finished(lines()) && child.exitCode === null)
    await new Promise((r) => setTimeout(r, 150))
  if (!finished(lines())) cut.push({ phase, name: `llegó hasta «${last}»`, ok: false })
  // Let WebKit flush localStorage before quitting.
  await new Promise((r) => setTimeout(r, 1200))
  child.kill()
  await new Promise((r) => setTimeout(r, 500))
}

const seen = (name) => (all) =>
  all.some((l) => l.name === name || (l.name === 'recorrido completo' && !l.ok))
await launch('first', 'recargar mantiene carpeta y carrera')
const contextFile = join(VAULT, '.campus', 'academic', 'context.json')
const context = existsSync(contextFile) ? JSON.parse(readFileSync(contextFile, 'utf8')) : null
await launch('second', 'segunda apertura sin errores')

const results = [...lines().filter((l) => l.name), ...cut]
results.push({
  name: 'la carrera quedó escrita en el disco',
  ok: context?.schemaVersion === 1 && typeof context?.context?.curriculumId === 'string',
  detail: context?.context?.curriculumId ?? 'falta context.json',
})
const expected = 21
if (results.length < expected)
  results.push({
    name: 'recorrido completo',
    ok: false,
    detail: `${results.length}/${expected} pasos`,
  })
for (const r of results)
  console.log(`  ${r.ok ? 'PASS' : 'FAIL'} ${r.name}${r.detail ? ` — ${r.detail}` : ''}`)
const bad = results.filter((r) => !r.ok).length
console.log(`\n${results.length - bad}/${results.length} — evidencia en ${OUT}`)
process.exitCode = bad ? 1 : 0
