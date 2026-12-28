;(() => {
  // What happens and when. Times in seconds.
  const F = window.film,
    {
      cam,
      cur,
      el,
      win,
      show,
      top,
      tilt,
      VW,
      away,
      point,
      click,
      type,
      thing,
      put,
      seg,
      inOut,
      out,
      inn,
      lerp,
      W,
      H,
      tall,
      rnd,
    } = F
  const R = Math.min(W, H),
    X = (x) => W * x,
    Y = (y) => H * y
  const DATE = window.FILM_DATE
  const text = F.PLAN + DATE
  const T1 = 5.9,
    T2 = 11.3,
    T3 = 15.45,
    END = 18
  window.END = END
  window.BLUR = [
    [0, 0.9],
    [T1, T1 + 1.7],
    [T2, T2 + 1.2],
    [T3, T3 + 0.9],
    [END - 0.8, END],
  ]
  const at = []
  const on = (t, f) =>
    at.push({ t, f: typeof f === 'function' ? f : Object.assign(() => {}, f) })
  let input, slider
  // Each scene says what part of the page it shows; the window takes that size.
  const today = (opts) => {
    const from = tall ? el('.hoy-hero') : el('.hoy-top')
    const y = top(from) - (tall ? 14 : 44)
    show(y, top(el('.ask')) + el('.ask').offsetHeight - y + (tall ? 14 : 22), opts)
  }
  const node = (name) =>
    [...F.app().querySelectorAll('.tree-map li')]
      .find((l) => l.textContent.includes(name))
      .querySelector('button')
  const disc = (name) => node(name).querySelector('.tree-disc') || node(name)
  on(0, () => {
    today({ now: true })
    cam.z.set(cam.z.x * 0.42)
    cam.rx.set(30)
    cam.ry.set(-22)
    cam.rz.set(-7)
    today({ near: 0.9 })
    tilt(5, -8, -1.5)
    cur.x.set(VW * 0.32)
    cur.y.set(360)
  })
  on(0.8, () => {
    input = el('.ask textarea, .ask input')
    cur.o.to = 1
    point(input, tall ? 0.7 : 0.62, tall ? 0.72 : 0.62)
    today({ near: tall ? 1.04 : 1.07 })
    tilt(0, 0, 0)
  })
  on(1.35, F.down)
  on(1.43, () => {
    F.up()
    click(input)
  })
  for (let i = 1; i <= text.length; i++)
    on(1.5 + 1.25 * (i / text.length), () => {
      input = el('.ask textarea, .ask input')
      type(input, text.slice(0, i))
    })
  on(2.7, () => point(el('.ask button[type=submit]')))
  on(3.12, F.down)
  on(3.18, () => {
    F.up()
    click(el('.ask button[type=submit]'))
  })
  on(3.24, () => {
    const c = el('.plan-card')
    const y = top(c) - (tall ? 14 : 46)
    show(y, c.offsetHeight + (tall ? 28 : 58), { near: 1 })
  })
  on(3.42, () => {
    slider = el('.plan-slider input')
    point(slider, window.sliderAt(slider), 0.5)
  })
  on(3.85, F.down)
  on(4.72, F.up)
  on(4.75, () => point(el('.plan-card-actions button[type=submit]')))
  on(5.1, F.down)
  on(5.17, () => {
    F.up()
    click(el('.plan-card-actions button[type=submit]'))
  })
  on(5.23, () => today({ near: 1.05 }))
  // covered: Carrera. The mate lands on a node, close up, and the camera leaves it.
  const landing = tall ? 'Análisis Matemático I' : 'Análisis Matemático II'
  const TREE = tall ? 560 : 590
  on(T1 + 0.62, { go: '/plan' })
  on(T1 + 0.66, () => {
    show(0, TREE, { now: true })
    F.size()
    const b = F.box(disc(landing))
    cam.x.set(b.x)
    cam.y.set(b.y)
    cam.z.set(cam.z.x * 2.3)
    cam.rx.set(0)
    cam.ry.set(0)
    cam.rz.set(0)
    cur.o.set(0)
    cur.x.set(b.x + 130)
    cur.y.set(b.y + 120)
  })
  on(T1 + 1.22, () => {
    show(0, TREE)
    cur.o.to = 1
    point(el('main button', 'Simular'))
  })
  on(T1 + 1.95, F.down)
  on(T1 + 2.02, () => {
    F.up()
    click(el('main button', 'Simular'))
  })
  const picks = ['Análisis Matemático II', 'Análisis de Sistemas', 'Inglés II', 'Física II']
  picks.forEach((p, i) => {
    const t = T1 + 2.2 + i * 0.55
    on(t, () => {
      point(disc(p), 0.6, 0.65)
      if (i) return
      // The second year and what it opens, for all four.
      const y = top(disc(p)) - (tall ? 60 : 58)
      show(y, TREE, { near: tall ? 1 : 1.07 })
    })
    on(t + 0.42, F.down)
    on(t + 0.47, () => {
      F.up()
      click(node(p))
    })
  })
  // The window opens until the whole degree is in it.
  on(T1 + 4.4, () => {
    away(60, 60)
    const map = el('.tree-map')
    const y = tall ? top(disc('Análisis Matemático II')) - 58 : 0
    show(y, tall ? 1000 : top(map) + map.offsetHeight + 20, {
      near: tall ? 1 : 1.04,
      w: tall ? VW : 1180,
    })
    tilt(7, -8, 1.5)
  })
  // covered: Hoy
  on(T2 + 0.5, { go: '/today' })
  on(T2 + 0.52, () => {
    const r = [...F.app().querySelectorAll('.hoy button')].find(
      (b) => /Proyecto final/.test(b.textContent) && !b.closest('.hoy-hero'),
    )
    if (r) click(r)
  })
  on(T2 + 0.54, () => {
    cam.rx.set(0)
    cam.ry.set(0)
    cam.rz.set(0)
    today({ now: true })
    F.size()
    cam.z.set(cam.z.x * 0.9)
    today({ near: 1.05 })
    const b = F.box(el('.hoy-orb .art-orb'))
    cur.o.set(1)
    cur.x.set(b.x - 200)
    cur.y.set(b.y + 130)
    point(el('.hoy-orb .art-orb'), 0.55, 0.7)
  })
  on(T2 + 1.3, F.down)
  on(T2 + 1.38, () => {
    F.up()
    click(el('.hoy-orb .art-orb'))
  })
  // The window closes in on the clock.
  on(T2 + 1.5, () => {
    away(190, 170)
    clock()
  })
  // Again as the page settles in the narrower window.
  for (const wait of [1.58, 1.66, 1.76, 1.9, 2.1]) on(T2 + wait, () => clock())
  const clock = () => {
    const h = el('.hoy-hero')
    const y = top(h) - (tall ? 24 : 62)
    show(y, h.offsetHeight + (tall ? 44 : 78), { w: tall ? 390 : 540 })
  }
  on(T2 + 1.7, { rate: 1415 })
  on(T2 + 3.7, { rate: 1 })
  at.sort((a, b) => a.t - b.t)
  window.actions = at
  // ---- slider drag, by hand
  window.sliderAt = (s) => {
    const k = (s.value - s.min) / (s.max - s.min)
    const r = s.getBoundingClientRect()
    return (12 + k * (r.width - 24)) / r.width
  }
  let from
  function drag(t) {
    if (t < 3.88 || t > 4.72 || !slider?.isConnected) return
    from ??= +slider.value
    const k = inOut(seg(t, 3.88, 4.62))
    const v = Math.round(lerp(from, Math.max(2, Math.round(from * 0.45)), k))
    if (+slider.value !== v) type(slider, String(v))
    point(slider, window.sliderAt(slider), 0.5)
    cur.x.k = 400
    if (t > 4.66) cur.x.k = 95
  }
  // ---- the things
  const around = [
    ['anillado', 0.36, -0.02, 0.8, -14, 1.0],
    ['calculadora', 0.27, 0.99, 0.86, 16, 0.9],
    ['termo', 0.17, 0.955, 0.13, 14, 1.2],
    ['alfajor', 0.2, 0.03, 0.16, -10, 1.1],
    ['resaltador', 0.24, 0.5, 1.01, 8, 0.7],
    ['hoja-3', 0.2, 0.66, -0.02, -16, 0.8],
    ['mate', 0.2, -0.01, 0.5, 10, 1.15],
  ].map(([n, w, x, y, r, p]) => ({
    d: thing(n, R * w * 1.25, p < 1 ? F.back : F.back),
    x,
    y,
    r,
    p,
  }))
  const sheets = Array.from({ length: 64 }, (_, i) => ({
    d: thing('hoja-' + (1 + (i % 3)), R * (0.5 + rnd() * 0.35)),
    a: rnd() * 6.283,
    l: 0.6 + rnd() * 0.7,
    t: rnd() * 0.42,
    sp: 0.8 + rnd() * 0.5,
    rx: rnd() * 360,
    ry: rnd() * 360,
    r: rnd() * 360,
  }))
  const mate = thing('mate', R * 1.0, F.over, 46.3, 52.6),
    pen = thing('resaltador', R * 1.25, F.over, 2, 97),
    alf = thing('alfajor', R * 0.72)
  const stroke = document.querySelector('#stroke'),
    say = document.querySelector('#say'),
    win0 = document.querySelector('#win'),
    camEl = document.querySelector('#cam'),
    curEl = document.querySelector('#cur')
  function draw(t) {
    drag(t)
    F.follow()
    F.size()
    // The clock goes last: the window shrinks away and leaves it.
    const shut = t > T3 ? inOut(seg(t - T3, 0.02, 0.4)) : 0
    const z = cam.z.x * (1 - shut * 0.999)
    win0.style.opacity = shut < 1 ? 1 : 0
    // Under a perspective Chromium stops drawing the text again as it grows, and it blurs: a
    // window that faces the lens has none.
    const lean = Math.abs(cam.rx.x) + Math.abs(cam.ry.x) + Math.abs(cam.rz.x) > 0.12
    camEl.style.transform = `${lean ? `perspective(1400px) rotateX(${cam.rx.x}deg) rotateY(${cam.ry.x}deg) rotate(${cam.rz.x}deg) ` : ''}scale(${z}) translate(${-cam.x.x}px,${-cam.y.x}px)`
    curEl.style.transform = `translate(${cur.x.x}px,${cur.y.x}px) scale(${cur.s.x * (0.45 + 0.45 / z)})`
    curEl.style.opacity = F.clamp(cur.o.x)
    // around the window: they burst out from behind it, then breathe
    const near = (cam.z.x * win.w.x) / W
    for (const [i, o] of around.entries()) {
      const k = out(seg(t, 0.02 + i * 0.05, 0.95 + i * 0.05))
      const push = 1 + (Math.max(0, near - 0.84) * 0.55 + shut * 0.16) * o.p
      const cx = 0.5 + (o.x - 0.5) * lerp(0.1, 1, k) * push,
        cy = 0.5 + (o.y - 0.5) * lerp(0.1, 1, k) * push
      put(
        o.d,
        X(cx) + Math.sin(t * 0.9 + i * 2) * 5,
        Y(cy) + Math.cos(t * 0.8 + i) * 7,
        lerp(0.4, 1, k) * lerp(1, push, 0.35),
        o.r + lerp(-120, 0, k) + Math.sin(t * 0.7 + i) * 2.5,
        k > 0 ? 1 : 0,
      )
    }
    // 1. the storm: sheets out of the number and into the lens; behind the last, a mate
    const u = t - T1
    for (const s of sheets) {
      // Past 1 it has gone by the lens and only keeps going, until it is off the picture.
      const k = Math.max(0, (u - s.t) / (0.62 / s.sp))
      if (k <= 0 || k >= 1.7) {
        put(s.d, 0, 0, 1, 0, 0)
        continue
      }
      const e = inn(k) * 0.85 + k * 0.15
      const far = e * s.l * Math.max(W, H)
      put(
        s.d,
        W / 2 + Math.cos(s.a) * far,
        H / 2 + Math.sin(s.a) * far,
        0.12 + Math.min(e, 1.05) * 3.1,
        s.r + k * 160,
        1,
        s.rx + k * 260,
        s.ry + k * 200,
      )
    }
    // the mate comes from beyond the lens and lands on a node of the tree
    {
      const k = seg(u, 0.36, 0.66),
        l = inOut(seg(u, 0.72, 1.32))
      const n = u > 0.68 && window.nodeBox ? window.nodeBox() : null
      const full = (Math.hypot(W, H) / R) * 1.35
      const land = n ? (n.w / (R * 0.94)) * 1.04 : 0.2
      if (u < 0.36 || u > 1.4) put(mate, 0, 0, 1, 0, 0)
      else
        put(
          mate,
          lerp(W / 2, n ? n.x : W / 2, l),
          lerp(H / 2, n ? n.y : H / 2, l),
          u < 0.72
            ? lerp(0.05, full, inOut(k))
            : Math.exp(lerp(Math.log(full), Math.log(land), l)),
          lerp(-150, 0, k) + l * 200,
          1 - seg(u, 1.27, 1.4),
        )
    }
    // 2. the marker crosses out the screen until nothing else is left
    {
      const v = t - T2
      if (v < 0 || v > 1.25) ((stroke.innerHTML = ''), put(pen, 0, 0, 1, 0, 0))
      else {
        const row = (i) => H * (0.095 + i * 0.2)
        const L = [0, 1, 2, 3, 4].map((i) => {
          const ends = [-0.16 * W, 1.16 * W]
          const [a, c] = i % 2 ? ends.reverse() : ends
          return [a, row(i) + H * 0.045, c, row(i) - H * 0.035]
        })
        const k = inOut(seg(v, 0, 0.56)) * L.length,
          o = seg(v, 0.78, 1.2)
        let inks = [],
          tip = null
        L.forEach(([a, b, c, d], i) => {
          const q = clamp01(k - i)
          if (q <= 0) return
          // It goes the way it came: along the stroke, one row after the other.
          const p0 = clamp01(inOut(o) * 1.6 - i * 0.15)
          if (p0 < q) inks.push(ink([a, b], [c, d], p0, q, H * 0.148, i))
          if (q < 1 || i === L.length - 1) tip = [lerp(a, c, q), lerp(b, d, q)]
        })
        const word = out(seg(v, 0.5, 0.66))
        const size = tall ? W * 0.34 : W * 0.24
        const grown = lerp(0.6, 1, word) + seg(v, 0.66, 0.9) * 0.05
        // Where two strokes cross there is twice the ink. The word is written on the ink, and
        // leaves with it.
        stroke.innerHTML =
          inks.map((d, i) => `<clipPath id="ink${i}"><path d="${d}"/></clipPath>`).join('') +
          `<clipPath id="ink">${inks.map((d) => `<path d="${d}"/>`).join('')}</clipPath>` +
          inks.map((d) => `<path d="${d}" fill="#ff5a1f"/>`).join('') +
          inks
            .slice(1)
            .map((d, i) => `<path d="${d}" clip-path="url(#ink${i})" fill="#f7511a"/>`)
            .join('') +
          (word > 0
            ? `<g clip-path="url(#ink)"><text transform="translate(${W / 2} ${H / 2 + size * 0.35}) scale(${grown})" text-anchor="middle" font-size="${size}">Dale.</text></g>`
            : '')
        {
          const go = inn(seg(v, 0.5, 0.74))
          if (tip && v < 0.76)
            put(
              pen,
              tip[0] + go * R,
              tip[1] + R * 0.1 - go * R * 0.3,
              1.25,
              -10 + Math.sin(v * 24) * 7,
              1,
            )
          else put(pen, 0, 0, 1, 0, 0)
        }
      }
    }
    // 3. the ball of the clock becomes something to eat
    {
      const v = t - T3
      if (v < 0) {
        put(alf, 0, 0, 1, 0, 0)
        say.style.opacity = 0
      } else {
        const n = window.orbBox ? window.orbBox() : { x: W / 2, y: H / 2, w: R * 0.4 }
        const k = inOut(seg(v, 0.0, 0.5))
        const go = inn(seg(v, 1.75, 2.3))
        const s0 = (n.w / (R * 0.72)) * 1.05
        put(
          alf,
          lerp(n.x, W / 2, k),
          lerp(n.y, H * 0.62, k) + go * H * 1.1,
          lerp(s0, 1, k) * (1 + Math.sin(v * 3) * 0.008),
          lerp(-90, -6, k) + go * 60,
          seg(v, 0, 0.05),
        )
        say.textContent = 'A boludear.'
        say.style.opacity = 1
        say.style.fontSize = (tall ? W * 0.148 : W * 0.135) + 'px'
        const up = out(seg(v, 0.34, 0.8))
        say.style.transform = `translateY(${-H * 0.3 + (1 - up) * H * 0.6 - go * H}px)`
        if (up <= 0) say.style.opacity = 0
      }
    }
  }
  const clamp01 = (x) => Math.min(1, Math.max(0, x))
  /** A marker's stroke between two points of its line: wavy edges, and a round, slanted end. */
  const ink = ([ax, ay], [bx, by], from, to, half, seed) => {
    const long = Math.hypot(bx - ax, by - ay)
    const ux = (bx - ax) / long,
      uy = (by - ay) / long
    const wave = (d, side) =>
      Math.sin(d * 0.021 + seed * 2.1 + side) * 0.05 +
      Math.sin(d * 0.057 + seed * 5 + side) * 0.025
    const at = (d, across) => [
      ax + ux * d - uy * across * half,
      ay + uy * d + ux * across * half,
    ]
    const p = []
    const start = from * long,
      stop = to * long
    // Every 24 of its own length, so the edge stays still while the stroke grows.
    const marks = [start]
    for (let d = Math.ceil(start / 24) * 24; d < stop; d += 24) marks.push(d)
    marks.push(stop)
    const end = (d, way) => {
      for (const a of [-60, -30, 0, 30, 60]) {
        const across = Math.sin((a * way * Math.PI) / 180)
        const out = Math.cos((a * Math.PI) / 180) * 0.42 * way + across * 0.2
        p.push(at(d + (out + wave(a * 9, seed) * 0.8) * half, across))
      }
    }
    for (const d of marks) p.push(at(d, -1 + wave(d, 0)))
    end(stop, 1)
    for (const d of marks.reverse()) p.push(at(d, 1 + wave(d, 3)))
    end(start, -1)
    const mid = (a, b) => `${((a[0] + b[0]) / 2).toFixed(1)} ${((a[1] + b[1]) / 2).toFixed(1)}`
    return (
      `M${mid(p.at(-1), p[0])}` +
      p
        .map(
          (q, i) => `Q${q[0].toFixed(1)} ${q[1].toFixed(1)} ${mid(q, p[(i + 1) % p.length])}`,
        )
        .join('') +
      'Z'
    )
  }
  const screen = (e) => {
    const r = e.getBoundingClientRect(),
      f = document.querySelector('#app').getBoundingClientRect(),
      k = f.width / F.win.w.x
    return {
      x: f.x + (r.x + r.width / 2) * k,
      y: f.y + (r.y + r.height / 2) * k,
      w: r.width * k,
    }
  }
  window.nodeBox = () => {
    try {
      return screen(disc(landing))
    } catch {
      return null
    }
  }
  let lastOrb
  window.orbBox = () => {
    try {
      const o = el('.art-orb')
      if (o && !lastOrb) lastOrb = screen(o)
    } catch {}
    return lastOrb || { x: W / 2, y: H / 2, w: R * 0.4 }
  }
  window.stepFilm = (t, dt) => {
    for (const s of [
      win.w,
      win.h,
      win.y,
      cam.x,
      cam.y,
      cam.z,
      cam.rx,
      cam.ry,
      cam.rz,
      cur.x,
      cur.y,
      cur.s,
      cur.o,
    ])
      s.step(dt)
    draw(t)
  }
})()
