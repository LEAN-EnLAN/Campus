/**
 * The artwork on the back of a glass folder: a domain-warped noise field shaded as the
 * surface of a liquid. Painted once per recipe, a few milliseconds a frame, and shared by
 * every folder that asks for the same one.
 *
 * From Glassmorphism Folder Cards by Kedhareswer Naidu (21st.dev). Ours: the colours,
 * which come from the theme, and the types.
 */
export interface ArtRecipe {
  /** `marble` folds the colours through each other; `streak` pulls them into a long exposure. */
  style: 'marble' | 'streak'
  /** Two or more `#rrggbb`, in the order they appear through the field. */
  colors: readonly string[]
  /** Size of the forms. Lower is larger and calmer. */
  scale: number
  /** How hard the field folds into itself. */
  warp: number
  /** Direction of the flow, in radians. */
  angle: number
  /** Specular highlight on the liquid surface, 0 to 1. */
  gloss: number
  /** Dark veins along the folds, 0 to 1. */
  veins: number
}

type Rgb = readonly [number, number, number]

/** Anything unreadable comes back mid-grey. */
export function hexToRgb(hex: string): Rgb {
  const n = /^#[0-9a-f]{6}$/i.test(hex) ? parseInt(hex.slice(1), 16) : 0x808080
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

/** A small, fast, seedable PRNG (mulberry32). */
export function rng(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** A stable small integer for a string, so the art follows the name. */
export function hashString(text: string): number {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619)
  return h >>> 0
}

/** Seeded gradient noise, summed into fractal octaves with a rotation between each. */
function makeFbm(seed: number): (x: number, y: number, octaves: number) => number {
  const random = rng(seed)
  const perm = new Uint8Array(512)
  const grad = new Float32Array(512)
  const p = Array.from({ length: 256 }, (_, i) => i)
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[p[i], p[j]] = [p[j]!, p[i]!]
  }
  for (let i = 0; i < 512; i++) perm[i] = p[i & 255]!
  for (let i = 0; i < 256; i++) {
    const a = random() * Math.PI * 2
    grad[i * 2] = Math.cos(a)
    grad[i * 2 + 1] = Math.sin(a)
  }
  const noise = (x: number, y: number): number => {
    const xi = Math.floor(x)
    const yi = Math.floor(y)
    const xf = x - xi
    const yf = y - yi
    const X = xi & 255
    const Y = yi & 255
    const at = (dx: 0 | 1, dy: 0 | 1) => {
      const h = perm[X + dx + perm[Y + dy]!]! * 2
      return grad[h]! * (xf - dx) + grad[h + 1]! * (yf - dy)
    }
    const d00 = at(0, 0)
    const d10 = at(1, 0)
    const d01 = at(0, 1)
    const d11 = at(1, 1)
    const u = xf * xf * xf * (xf * (xf * 6 - 15) + 10)
    const v = yf * yf * yf * (yf * (yf * 6 - 15) + 10)
    return d00 + u * (d10 - d00) + v * (d01 - d00 + u * (d11 - d01 - d10 + d00))
  }
  return (x, y, octaves) => {
    let sum = 0
    let amp = 0.5
    for (let i = 0; i < octaves; i++) {
      sum += amp * noise(x, y)
      const nx = 1.6 * x + 1.2 * y + 7.1
      y = -1.2 * x + 1.6 * y + 3.3
      x = nx
      amp *= 0.5
    }
    return sum
  }
}

export interface ArtJob {
  width: number
  height: number
  pixels: Uint8ClampedArray<ArrayBuffer>
  /** Paints up to `rows` more rows. True once the picture is finished. */
  step: (rows: number) => boolean
}

/**
 * The artwork, as a job that can be spread over several frames. The field is warped
 * twice, normalised by its own percentiles so every seed spans the whole palette, and
 * then lit as the height of a liquid: its slope gives a normal, the normal a highlight.
 */
export function createArtJob(
  width: number,
  height: number,
  recipe: ArtRecipe,
  seed: number,
): ArtJob {
  const w = Math.max(1, Math.round(width))
  const h = Math.max(1, Math.round(height))
  const { scale, warp, gloss, veins } = recipe
  const colors = recipe.colors.map(hexToRgb)
  const streak = recipe.style === 'streak'
  const fbm = makeFbm(seed * 977 + 13)
  const random = rng(seed + 1)
  const ox = random() * 50
  const oy = random() * 50
  const angle = recipe.angle + (random() - 0.5) * 0.5
  const ca = Math.cos(angle)
  const sa = Math.sin(angle)
  const m = Math.min(w, h)
  // Sampled on a half-resolution grid, with a one-cell apron, and brought up with
  // Catmull-Rom, which keeps the slope continuous for the light: a quarter of the noise.
  const gw = Math.ceil(w / 2) + 3
  const gh = Math.ceil(h / 2) + 3
  const G = new Float32Array(gw * gh)
  const GQ = new Float32Array(gw * gh)
  const F = new Float32Array(w * h)
  const Q = new Float32Array(w * h)
  const pixels = new Uint8ClampedArray(w * h * 4)
  let row = 0

  function field(gy: number) {
    for (let gx = 0; gx < gw; gx++) {
      const u = ((gx - 1) * 2 - w / 2) / m
      const v = ((gy - 1) * 2 - h / 2) / m
      let px = (u * ca - v * sa) * scale
      let py = (u * sa + v * ca) * scale
      if (streak) {
        px *= 0.14
        py *= 2.2
      }
      px += ox
      py += oy
      const qx = fbm(px, py, 3)
      const qy = fbm(px + 5.2, py + 1.3, 3)
      const rx = fbm(px + warp * qx + 1.7, py + warp * qy + 9.2, 3)
      const ry = fbm(px + warp * qx + 8.3, py + warp * qy + 2.8, 3)
      G[gy * gw + gx] = fbm(px + warp * rx, py + warp * ry, 4)
      GQ[gy * gw + gx] = Math.sqrt(qx * qx + qy * qy)
    }
  }

  function upsample() {
    // Pixel x sits on column x/2 + 1: exactly on a sample, or halfway between two.
    const between = (from: Float32Array, i: number, by: number) =>
      (-from[i - by]! + 9 * from[i]! + 9 * from[i + by]! - from[i + 2 * by]!) / 16
    const wide = new Float32Array(w * gh)
    for (let gy = 0; gy < gh; gy++)
      for (let x = 0; x < w; x++) {
        const i = gy * gw + (x >> 1) + 1
        wide[gy * w + x] = x & 1 ? between(G, i, 1) : G[i]!
      }
    for (let y = 0; y < h; y++) {
      const c = (y >> 1) + 1
      for (let x = 0; x < w; x++) {
        const i = y * w + x
        F[i] = y & 1 ? between(wide, c * w + x, w) : wide[c * w + x]!
        const g = c * gw + (x >> 1) + 1
        const q = (at: number) => (x & 1 ? (GQ[at]! + GQ[at + 1]!) / 2 : GQ[at]!)
        Q[i] = y & 1 ? (q(g) + q(g + gw)) / 2 : q(g)
      }
    }
  }

  function colorize() {
    // Percentiles from a sample, not a full sort: cheap and just as stable.
    const stride = Math.max(1, Math.floor(F.length / 4096))
    const sample = F.filter((_, i) => i % stride === 0).sort()
    const lo = sample[Math.floor(sample.length * 0.02)]!
    const hi = sample[Math.floor(sample.length * 0.98)]!
    const k = 1 / (hi - lo || 1)
    const slope = k * m * 0.012
    const last = colors.length - 1
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = y * w + x
        const t = Math.min(1, Math.max(0, (F[i]! - lo) * k)) * last
        const stop = Math.min(last - 1, Math.floor(t))
        const a = colors[stop]!
        const b = colors[stop + 1]!
        let f = t - stop
        f = f * f * (3 - 2 * f)
        const gx = (F[x < w - 1 ? i + 1 : i]! - F[x > 0 ? i - 1 : i]!) * slope
        const gy = (F[y < h - 1 ? i + w : i]! - F[y > 0 ? i - w : i]!) * slope
        const light = (gx * 0.55 + gy * 0.65 + 0.52) / Math.sqrt(gx * gx + gy * gy + 1)
        const shine = Math.pow(Math.max(0, light), 24) * gloss * 255
        const silk = 1 + 0.035 * Math.sin((t / last) * 150 + Q[i]! * 24)
        const vein = veins * Math.max(0, 1 - Math.abs(Q[i]! - 0.42) * 14) * 0.6
        const lit = (0.82 + 0.28 * light) * silk * (1 - vein)
        for (const c of [0, 1, 2] as const)
          pixels[i * 4 + c] = (a[c] + (b[c] - a[c]) * f) * lit + shine
        pixels[i * 4 + 3] = 255
      }
  }

  return {
    width: w,
    height: h,
    pixels,
    step(rows) {
      const end = Math.min(gh, row + Math.max(1, rows))
      while (row < end) field(row++)
      if (row < gh) return false
      upsample()
      colorize()
      return true
    },
  }
}

const done = new Map<string, Promise<HTMLCanvasElement>>()
const queue: { job: ArtJob; finish: (canvas: HTMLCanvasElement) => void }[] = []

function pump() {
  const until = performance.now() + 7
  while (queue[0] && performance.now() < until) {
    const { job, finish } = queue[0]
    if (!job.step(4)) continue
    queue.shift()
    const canvas = document.createElement('canvas')
    canvas.width = job.width
    canvas.height = job.height
    canvas
      .getContext('2d')
      ?.putImageData(new ImageData(job.pixels, job.width, job.height), 0, 0)
    finish(canvas)
  }
  if (queue.length > 0) requestAnimationFrame(pump)
}

/** The finished picture, from the shared painter. */
export function paintArt(
  recipe: ArtRecipe,
  seed: number,
  width: number,
  height: number,
): Promise<HTMLCanvasElement> {
  const key = JSON.stringify([recipe, seed, width, height])
  let picture = done.get(key)
  if (!picture) {
    picture = new Promise((finish) => {
      queue.push({ job: createArtJob(width, height, recipe, seed), finish })
      if (queue.length === 1) requestAnimationFrame(pump)
    })
    done.set(key, picture)
  }
  return picture
}
