;(() => {
  // The film: the real demo in a window, a camera, a pointer, and things that fly.
  const $ = (s) => document.querySelector(s)
  const W = innerWidth,
    H = innerHeight,
    tall = H > W
  const app = () => $('#app').contentDocument
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x))
  const seg = (t, a, b) => clamp((t - a) / (b - a))
  const inOut = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2)
  const out = (x) => 1 - Math.pow(1 - x, 4),
    inn = (x) => x * x * x,
    lerp = (a, b, k) => a + (b - a) * k
  const rnd = (() => {
    let s = 7
    return () => (s = (s * 16807) % 2147483647) / 2147483647
  })()
  class Spring {
    constructor(x, k = 120, z = 1) {
      this.x = x
      this.v = 0
      this.to = x
      this.k = k
      this.c = 2 * Math.sqrt(k) * z
    }
    step(dt) {
      for (let i = 0; i < 4; i++) {
        const h = dt / 4
        this.v += (-this.k * (this.x - this.to) - this.c * this.v) * h
        this.x += this.v * h
      }
      return this.x
    }
    set(x) {
      this.x = this.to = x
      this.v = 0
    }
  }
  const cam = {
    x: new Spring(0, 84),
    y: new Spring(0, 84),
    z: new Spring(0.6, 84),
    rx: new Spring(0, 40),
    ry: new Spring(0, 40),
    rz: new Spring(0, 40),
  }
  const cur = {
    x: new Spring(200, 95, 0.95),
    y: new Spring(420, 95, 0.95),
    s: new Spring(1, 700, 0.8),
    o: new Spring(0, 200),
  }
  const el = (sel, text) => {
    const all = [...app().querySelectorAll(sel)]
    return text ? all.find((e) => e.textContent.includes(text)) : all[0]
  }
  // ---- the window: as wide and as tall as what it is showing, never cut by the picture
  const VW = tall ? 390 : 780
  const win = {
    w: new Spring(VW, 90),
    h: new Spring(tall ? 516 : 402, 90),
    y: new Spring(0, 90),
  }
  $('#win').style.borderRadius = tall ? '38px' : ''
  $('#bar').style.display = tall ? 'none' : ''
  const size = () => {
    const w = Math.round(win.w.x),
      h = Math.round(win.h.x)
    Object.assign($('#win').style, { width: w + 'px', height: h + 'px', left: -w / 2 + 'px' })
    const page = app()?.documentElement
    if (!page) return
    // Above the top of the page there is only more window.
    page.style.paddingTop = Math.max(0, -win.y.x) + 'px'
    app().defaultView.scrollTo({ left: 0, top: win.y.x, behavior: 'instant' })
  }
  /** Shows the page from `y` down, in a window `h` tall that fits whole with its margin. */
  const show = (y, h, { near = 1, w = VW, now = false } = {}) => {
    const z = Math.min((W - (tall ? 26 : 96)) / w, (H - (tall ? 26 : 56)) / h) * near
    const to = [
      [win.y, y],
      [win.h, h],
      [win.w, w],
      [cam.x, 0],
      [cam.y, h / 2],
      [cam.z, z],
    ]
    for (const [spring, value] of to) now ? spring.set(value) : (spring.to = value)
  }
  /** Where something is on the page, whatever the scroll. */
  const top = (e) =>
    e.getBoundingClientRect().y +
    app().defaultView.scrollY -
    (parseFloat(app().documentElement.style.paddingTop) || 0)
  const box = (e) => {
    const r = e.getBoundingClientRect()
    return { x: r.x + r.width / 2 - win.w.x / 2, y: r.y + r.height / 2, w: r.width }
  }
  const tilt = (x, y, z = 0) => {
    cam.rx.to = x
    cam.ry.to = y
    cam.rz.to = z
  }
  // The pointer goes after its target, which may be moving with the page.
  let aim = null
  const point = (e, fx = 0.5, fy = 0.5) => {
    aim = { e, fx, fy }
    follow()
  }
  const follow = () => {
    if (!aim?.e.isConnected) return
    const r = aim.e.getBoundingClientRect()
    cur.x.to = r.x + r.width * aim.fx - win.w.x / 2
    cur.y.to = r.y + r.height * aim.fy
  }
  const away = (dx, dy) => {
    aim = null
    cur.x.to += dx
    cur.y.to += dy
    cur.o.to = 0
  }
  const fire = (e, type, extra = {}) => {
    const r = e.getBoundingClientRect(),
      w = e.ownerDocument.defaultView
    const C = type.startsWith('pointer') ? w.PointerEvent : w.MouseEvent
    e.dispatchEvent(
      new C(type, {
        bubbles: true,
        cancelable: true,
        composed: true,
        view: w,
        clientX: r.x + r.width / 2,
        clientY: r.y + r.height / 2,
        button: 0,
        buttons: /down/.test(type) ? 1 : 0,
        pointerType: 'mouse',
        detail: 1,
        ...extra,
      }),
    )
  }
  const down = () => {
      cur.s.to = 0.78
    },
    up = () => {
      cur.s.to = 1
    }
  const click = (e) => {
    for (const t of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']) fire(e, t)
    if (e.focus) e.focus({ preventScroll: true })
  }
  const type = (e, v) => {
    const w = e.ownerDocument.defaultView
    const P = e.tagName === 'TEXTAREA' ? w.HTMLTextAreaElement : w.HTMLInputElement
    Object.getOwnPropertyDescriptor(P.prototype, 'value').set.call(e, v)
    e.dispatchEvent(new w.Event('input', { bubbles: true }))
  }
  size()
  $('#app').src = '/demo'
  const PLAN = '80 páginas del proyecto final para el '
  // ---- objects
  const over = $('#over'),
    back = $('#back')
  function thing(name, w, parent = over, ox = 50, oy = 50) {
    const d = document.createElement('div')
    d.className = 'o'
    d.style.width = w + 'px'
    d.innerHTML = `<img src="/__film/objects/${name}.webp">`
    parent.append(d)
    d.w = w
    d.ox = ox
    d.oy = oy
    d.style.transformOrigin = `${ox}% ${oy}%`
    return d
  }
  const put = (d, x, y, s = 1, r = 0, o = 1, rx = 0, ry = 0, blur = 0) => {
    d.style.opacity = o
    d.style.visibility = o > 0 ? '' : 'hidden'
    d.style.filter = blur ? `blur(${blur}px)` : ''
    d.style.transform = `translate(${x}px,${y}px) translate(${-d.ox}%,${-d.oy}%) perspective(900px) rotateX(${rx}deg) rotateY(${ry}deg) rotate(${r}deg) scale(${s})`
  }
  window.film = {
    VW,
    win,
    size,
    show,
    top,
    follow,
    away,
    W,
    H,
    tall,
    cam,
    cur,
    el,
    box,
    tilt,
    point,
    fire,
    down,
    up,
    click,
    type,
    PLAN,
    thing,
    put,
    over,
    back,
    seg,
    inOut,
    out,
    inn,
    lerp,
    clamp,
    rnd,
    Spring,
    app,
  }
})()
