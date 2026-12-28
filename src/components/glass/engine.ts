import type { StudyPart } from '@/domain/study-data'

import type { Sky } from '@/domain/weather'

import { AIR, CLOUDS, LAMPS, LEAST_CLOUD, TONES, type SceneLook } from './scene'
import { BALL, DAYLIGHT, PANE, SCENE, SKY, VERTEX } from './shaders'

/**
 * One WebGL context for every piece of glass in the window, and one for the sky.
 *
 * The cloth is rendered once into the backdrop canvas and uploaded as a texture
 * (sharp, and a tiny copy that reads as blur). Each piece draws into the shared
 * context and copies the result to its own 2D canvas, so it scrolls with its
 * element. Nothing here runs unless something asked for a redraw.
 */
export interface Piece {
  canvas: HTMLCanvasElement
  draw: () => void
  visible: boolean
}

type Uniform = number | readonly number[]
interface Program {
  use: (uniforms: Record<string, Uniform>) => void
}

interface Gl {
  canvas: HTMLCanvasElement
  gl: WebGLRenderingContext
  cloth: Program
  pane: Program
  ball: Program
  scene: WebGLTexture
  soft: WebGLTexture
  weather: WebGLTexture
}

export interface Shape {
  /** Where the piece is in the window, CSS pixels. */
  x: number
  y: number
  width: number
  height: number
}

const SOFT_SIZE = 48
const MAX_DPR = 2

let gl: Gl | null | undefined
/** Has it ever worked here? Then a failure is the graphics card's, and passes. */
let worked = false
let retry = 0
let look: SceneLook | null = null
let view = { width: 1, height: 1 }
let surface: readonly number[] = [1, 1, 1]
/** Towards the lamp, in screen space: up and to the left. */
const LAMP: readonly [number, number] = [-0.55, -0.83]
/** The first run previews the light of the part of the day being picked. */
let preview: StudyPart | null = null
const pieces = new Set<Piece>()
let frame = 0

const SAMPLERS = new Set(['u_scene', 'u_soft', 'u_sky'])

export const canDrawGlass = () => typeof WebGLRenderingContext !== 'undefined'

function compile(context: WebGLRenderingContext, fragment: string): Program {
  const program = context.createProgram()
  for (const [type, source] of [
    [context.VERTEX_SHADER, VERTEX],
    [context.FRAGMENT_SHADER, fragment],
  ] as const) {
    const shader = context.createShader(type)!
    context.shaderSource(shader, source)
    context.compileShader(shader)
    context.attachShader(program, shader)
  }
  context.bindAttribLocation(program, 0, 'a_pos')
  context.linkProgram(program)
  if (!context.getProgramParameter(program, context.LINK_STATUS))
    throw new Error(context.getProgramInfoLog(program) ?? 'shader')
  const places = new Map<string, WebGLUniformLocation | null>()
  return {
    use(uniforms) {
      context.useProgram(program)
      for (const [name, value] of Object.entries(uniforms)) {
        if (!places.has(name)) places.set(name, context.getUniformLocation(program, name))
        const place = places.get(name)!
        if (typeof value === 'number') {
          if (SAMPLERS.has(name)) context.uniform1i(place, value)
          else context.uniform1f(place, value)
        } else if (value.length === 2) context.uniform2f(place, value[0]!, value[1]!)
        else context.uniform3f(place, value[0]!, value[1]!, value[2]!)
      }
    },
  }
}

function texture(context: WebGLRenderingContext): WebGLTexture {
  const made = context.createTexture()
  context.bindTexture(context.TEXTURE_2D, made)
  for (const [key, value] of [
    [context.TEXTURE_MIN_FILTER, context.LINEAR],
    [context.TEXTURE_MAG_FILTER, context.LINEAR],
    [context.TEXTURE_WRAP_S, context.CLAMP_TO_EDGE],
    [context.TEXTURE_WRAP_T, context.CLAMP_TO_EDGE],
  ] as const)
    context.texParameteri(context.TEXTURE_2D, key, value)
  return made
}

/** The one shape everything is drawn on. */
function square(context: WebGLRenderingContext) {
  context.bindBuffer(context.ARRAY_BUFFER, context.createBuffer())
  context.bufferData(
    context.ARRAY_BUFFER,
    new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
    context.STATIC_DRAW,
  )
  context.enableVertexAttribArray(0)
  context.vertexAttribPointer(0, 2, context.FLOAT, false, 0, 0)
}

function start(): Gl | null {
  if (gl !== undefined) return gl
  if (retry) return null
  if (!canDrawGlass()) return (gl = null)
  const canvas = document.createElement('canvas')
  const context = canvas.getContext('webgl', { alpha: true, antialias: false })
  if (!context) return failed()
  try {
    square(context)
    gl = {
      canvas,
      gl: context,
      cloth: compile(context, SCENE),
      pane: compile(context, PANE),
      ball: compile(context, BALL),
      scene: texture(context),
      soft: texture(context),
      weather: texture(context),
    }
    clearWeather(gl)
  } catch {
    return failed()
  }
  worked = true
  // The system can take the context back (sleep, driver reset): start over on another.
  // Until then the panes keep their last picture, which is in their own canvas.
  canvas.addEventListener('webglcontextlost', () => {
    gl = undefined
    tryLater(200)
  })
  return gl
}

function failed(): null {
  if (worked) tryLater(4000)
  else gl = null
  return null
}

function tryLater(ms: number) {
  window.clearTimeout(retry)
  retry = window.setTimeout(() => {
    retry = 0
    repaint()
  }, ms)
}

let backdrop: HTMLCanvasElement | null = null

function upload(
  context: WebGLRenderingContext,
  unit: number,
  into: WebGLTexture,
  from: HTMLCanvasElement,
) {
  context.activeTexture(context.TEXTURE0 + unit)
  context.bindTexture(context.TEXTURE_2D, into)
  context.texImage2D(
    context.TEXTURE_2D,
    0,
    context.RGBA,
    context.RGBA,
    context.UNSIGNED_BYTE,
    from,
  )
}

/** Size the shared canvas for the next draw. Growing only: resizing reallocates it. */
function fit({ canvas, gl: context }: Gl, width: number, height: number) {
  if (canvas.width < width) canvas.width = width
  if (canvas.height < height) canvas.height = height
  context.viewport(0, 0, width, height)
  context.clearColor(0, 0, 0, 0)
  context.clear(context.COLOR_BUFFER_BIT)
}

/** What was just drawn, onto a piece's own canvas. */
function copy({ canvas }: Gl, out: CanvasRenderingContext2D, width: number, height: number) {
  out.clearRect(0, 0, width, height)
  out.drawImage(canvas, 0, canvas.height - height, width, height, 0, 0, width, height)
}

/** Paint the scene for the window as it is now, then every piece over it. */
function repaint() {
  if (!backdrop || !look) return
  const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR)
  // Not the window: a classic scrollbar takes its width off the page.
  view = { width: backdrop.clientWidth, height: backdrop.clientHeight }
  if (!view.width || !view.height) return
  // Before the canvas is sized, which empties it: with nothing to draw with, what was
  // there stays.
  const g = start()
  const ctx = backdrop.getContext('2d')
  if (!g || !ctx) return
  backdrop.width = Math.round(view.width * dpr)
  backdrop.height = Math.round(view.height * dpr)
  const { dark, full } = look
  const lamp = LAMPS[preview ?? look.part]
  fit(g, backdrop.width, backdrop.height)
  g.cloth.use({
    u_size: [view.width, view.height],
    u_tone: TONES[dark ? 'dark' : 'light'],
    u_lamp: lamp.from,
    u_tint: lamp.tint,
    // Under a full sky the cloth lies flatter: one thing to look at, not two.
    u_depth: (full ? 1 : 0.4) * (1 - 0.55 * (weather?.sky.cover ?? 0)),
    u_dark: dark ? 1 : 0,
  })
  g.gl.drawArrays(g.gl.TRIANGLE_STRIP, 0, 4)
  copy(g, ctx, backdrop.width, backdrop.height)

  // Halving a few times is a cheap, wide blur.
  let from: HTMLCanvasElement = backdrop
  for (const size of [512, 192, SOFT_SIZE]) {
    const next = document.createElement('canvas')
    next.width = size
    next.height = Math.max(8, Math.round((size * view.height) / view.width))
    const small = next.getContext('2d')!
    small.imageSmoothingQuality = 'high'
    small.drawImage(from, 0, 0, next.width, next.height)
    from = next
  }
  upload(g.gl, 0, g.scene, backdrop)
  upload(g.gl, 1, g.soft, from)
  paintSky(true)
  redraw()
}

/** Redraw the glass on screen in the next frame. */
export function redraw() {
  if (frame) return
  frame = requestAnimationFrame(() => {
    frame = 0
    for (const piece of pieces) if (piece.visible) piece.draw()
  })
}

/** A backdrop that left the page: nothing is painted for it any more. */
export function dropBackdrop(canvas: HTMLCanvasElement) {
  if (backdrop === canvas) backdrop = null
}

export function setBackdrop(
  canvas: HTMLCanvasElement,
  next: SceneLook,
  paper: readonly number[],
) {
  backdrop = canvas
  look = next
  surface = paper
  repaint()
}

/** No weather: one clear pixel, so the panes need not know. */
function clearWeather({ gl: context, weather: into }: Gl) {
  context.activeTexture(context.TEXTURE2)
  context.bindTexture(context.TEXTURE_2D, into)
  context.texImage2D(
    context.TEXTURE_2D,
    0,
    context.RGBA,
    1,
    1,
    0,
    context.RGBA,
    context.UNSIGNED_BYTE,
    new Uint8Array(4),
  )
}

/** `time` is the sky's own clock, in seconds: it stops when the drawing does. */
let weather: { canvas: HTMLCanvasElement; sky: Sky; time: number; last: number } | null = null
let drifting = 0

/**
 * The two skies draw straight onto their own canvas, because one never stops and the
 * other follows a finger: copying every picture out of the shared context cost more
 * than drawing it.
 */
const skies = new WeakMap<HTMLCanvasElement, { gl: WebGLRenderingContext; sky: Program }>()

function startSky(canvas: HTMLCanvasElement, fragment = SKY) {
  const made = skies.get(canvas)
  if (made) return made
  const context = canvas.getContext('webgl', { alpha: true, antialias: false })
  if (!context || context.isContextLost()) return null
  try {
    square(context)
    const next = { gl: context, sky: compile(context, fragment) }
    skies.set(canvas, next)
    canvas.addEventListener(
      'webglcontextlost',
      (event) => {
        // Only a prevented loss is ever given back.
        event.preventDefault()
        skies.delete(canvas)
      },
      { once: true },
    )
    // Nothing else may be moving, and a sky that comes back empty would stay empty.
    canvas.addEventListener(
      'webglcontextrestored',
      () => (canvas === weather?.canvas ? repaint() : daylight.get(canvas)?.()),
      { once: true },
    )
    return next
  } catch {
    return null
  }
}

/** The last picture of each sky of the hours, to paint it again. */
const daylight = new WeakMap<HTMLCanvasElement, () => void>()

/**
 * A canvas that left the page gives its context back at once. A window has about
 * sixteen: left to the garbage collector, visits to Ajustes used them up and the
 * system took away the oldest, the one all the glass is drawn with.
 */
function releaseSky(canvas: HTMLCanvasElement) {
  // Later: an effect that runs twice takes the canvas away and brings the same one.
  window.setTimeout(() => {
    const own = skies.get(canvas)
    if (!own || canvas.isConnected) return
    skies.delete(canvas)
    own.gl.getExtension('WEBGL_lose_context')?.loseContext()
  })
}

/** Across the window, CSS pixels a second. Still air moves the clouds too, barely. */
const cloudSpeed = (sky: Sky) => sky.wind[0] * 0.35 + (sky.wind[0] < 0 ? -2 : 2)

/**
 * Clouds have no edges to keep: half the pixels, or fewer. Rain needs them all.
 * Handing the picture to the glass is the dear part, so only when it will redraw.
 */
function paintSky(forGlass: boolean) {
  if (!weather || !look || !view.width) return
  const { sky, canvas } = weather
  const g = start()
  const own = startSky(canvas)
  if (!g || !own) return
  const { dark, full, part } = look
  const raining = full && sky.rain > 0
  const scale = raining ? 1 : 0.5
  const width = Math.round(view.width * scale)
  const height = Math.round(view.height * scale)
  const now = performance.now()
  // Coming back to the window carries on from the same picture, without a jump.
  const time = (weather.time += Math.min(now - weather.last, 400) / 1000)
  weather.last = now
  const lamp = LAMPS[preview ?? part]
  if (canvas.width !== width) canvas.width = width
  if (canvas.height !== height) canvas.height = height
  own.gl.viewport(0, 0, width, height)
  own.sky.use({
    u_size: [view.width, view.height],
    u_tone: CLOUDS[dark ? 'dark' : 'light'],
    u_lamp: lamp.from,
    u_tint: lamp.tint,
    u_dark: dark ? 1 : 0,
    u_air: AIR[dark ? 'dark' : 'light'],
    u_cover: Math.max(LEAST_CLOUD, sky.cover),
    u_rain: raining ? sky.rain : 0,
    u_fog: sky.fog ? 1 : 0,
    u_storm: sky.storm ? 1 : 0,
    u_blue: part === 'day' || dark ? 1 - sky.cover ** 2 : 0,
    u_strength: full ? 0.95 : 0.8,
    u_time: time,
    // Sideways mostly: this is a window, not a map.
    u_drift: [time * cloudSpeed(sky), time * sky.wind[1] * 0.08],
    u_slant: Math.max(-0.35, Math.min(0.35, -sky.wind[0] / 110)),
  })
  own.gl.drawArrays(own.gl.TRIANGLE_STRIP, 0, 4)
  if (!forGlass) return
  g.gl.pixelStorei(g.gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true)
  upload(g.gl, 2, g.weather, canvas)
  g.gl.pixelStorei(g.gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false)
}

/**
 * The weather over the cloth, or none. Clouds move a few pixels a second, so they are
 * drawn three to six times a second and the glass follows every two; rain is drawn
 * at twenty.
 */
export function setWeather(canvas: HTMLCanvasElement, sky: Sky | null) {
  weather = sky && { canvas, sky, time: weather?.time ?? 600, last: performance.now() }
  if (!sky) {
    window.clearTimeout(drifting)
    canvas.width = 0
    if (gl) clearWeather(gl)
    releaseSky(canvas)
    return repaint()
  }
  repaint()
  drift()
}

/** Since the glass was last given the sky, in milliseconds. */
let turn = 0

/** Keeps the sky moving while somebody is looking, and otherwise sets no timer at all. */
export function drift() {
  window.clearTimeout(drifting)
  if (!weather || document.hidden || !document.hasFocus()) return
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const { sky } = weather
  const raining = look?.full && sky.rain > 0
  const pause =
    1000 / (raining ? 20 : Math.max(3, Math.min(6, Math.abs(cloudSpeed(sky)) / 1.5)))
  drifting = window.setTimeout(() => {
    turn += pause
    const glassToo = turn >= 2000
    paintSky(glassToo)
    if (glassToo) {
      turn = 0
      redraw()
    }
    drift()
  }, pause)
}

export function resizeBackdrop() {
  repaint()
}

export function previewPart(part: StudyPart | null) {
  preview = part
  repaint()
}

export function addPiece(piece: Piece): () => void {
  pieces.add(piece)
  redraw()
  return () => {
    pieces.delete(piece)
    releaseSky(piece.canvas)
  }
}

function render(
  target: HTMLCanvasElement,
  shape: Shape,
  program: 'pane' | 'ball',
  uniforms: Record<string, Uniform>,
): boolean {
  const g = start()
  if (!g || !look || shape.width < 1 || shape.height < 1) return false
  const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR)
  const width = Math.round(shape.width * dpr)
  const height = Math.round(shape.height * dpr)
  const { gl: context } = g
  fit(g, width, height)
  g[program].use({
    u_scene: 0,
    u_soft: 1,
    u_sky: 2,
    u_size: [shape.width, shape.height],
    u_origin: [shape.x, shape.y],
    u_view: [view.width, view.height],
    u_light: LAMP,
    u_surface: surface,
    u_dark: look.dark ? 1 : 0,
    ...uniforms,
  })
  context.drawArrays(context.TRIANGLE_STRIP, 0, 4)
  if (target.width !== width) target.width = width
  if (target.height !== height) target.height = height
  const out = target.getContext('2d')
  if (!out) return false
  copy(g, out, width, height)
  return true
}

export const drawPane = (
  target: HTMLCanvasElement,
  shape: Shape,
  material: { radius: number; bevel: number; fill: number },
) =>
  render(target, shape, 'pane', {
    u_radius: material.radius,
    u_bevel: material.bevel,
    u_fill: material.fill,
  })

export const drawBall = (
  target: HTMLCanvasElement,
  shape: Shape,
  liquid: {
    color: readonly number[]
    level: number
    time: number
    sway: number
    lamp: readonly [number, number]
  },
) =>
  render(target, shape, 'ball', {
    u_liquid: liquid.color,
    u_level: liquid.level,
    u_time: liquid.time,
    u_sway: liquid.sway,
    u_light: liquid.lamp,
  })

/** A place in a drawing: its middle and half its size, CSS pixels. */
export interface Spot {
  at: readonly [number, number]
  half: readonly [number, number]
}

/** The sky over the hours of study. False when there is nothing to draw it with. */
export function drawDaylight(
  canvas: HTMLCanvasElement,
  size: { width: number; height: number },
  sky: {
    /** How much of each light there is: day, dusk and night. */
    part: readonly [number, number, number]
    sun: Spot
    moon: Spot
    /** What is written on it: the sky is quiet behind. */
    words: Spot
    lens: Spot
    radius: number
    phase: number
    /** Its minute of the day: clouds and stars go with it. */
    time: number
    /** Where it starts to thin out, and where nothing is left. */
    fade: readonly [number, number]
    dark: boolean
  },
): boolean {
  daylight.set(canvas, () => drawDaylight(canvas, size, sky))
  const own = size.width < 1 ? null : startSky(canvas, DAYLIGHT)
  if (!own) return false
  const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR)
  const width = Math.round(size.width * dpr)
  const height = Math.round(size.height * dpr)
  if (canvas.width !== width) canvas.width = width
  if (canvas.height !== height) canvas.height = height
  own.gl.viewport(0, 0, width, height)
  own.sky.use({
    u_size: [size.width, size.height],
    u_part: sky.part,
    u_sun: sky.sun.at,
    u_moon: sky.moon.at,
    u_disc: [sky.sun.half[0], sky.moon.half[0]],
    u_words: sky.words.at,
    u_words_half: sky.words.half,
    u_lens: sky.lens.at,
    u_lens_half: sky.lens.half,
    u_radius: sky.radius,
    u_phase: sky.phase,
    u_time: sky.time,
    u_fade: sky.fade,
    u_dark: sky.dark ? 1 : 0,
  })
  own.gl.drawArrays(own.gl.TRIANGLE_STRIP, 0, 4)
  return true
}
