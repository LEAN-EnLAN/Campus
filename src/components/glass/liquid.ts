import { useEffect, type RefObject } from 'react'

/**
 * Glass that bends whatever part of the page is behind it, text included.
 *
 * The scene's own glass (engine.ts) refracts a picture it draws itself. A bar that goes
 * over a live page cannot: here the browser does the bending, with a displacement map
 * worked out for the element's shape and handed to `backdrop-filter`. The profile and
 * the law are the ones of a real slab: a convex rim, Snell with glass's 1.5. No channel
 * is split from the others, so there are no coloured edges.
 *
 * Only Chromium takes an SVG filter in `backdrop-filter`. Elsewhere, and for someone who
 * asked for less transparency, the stylesheet's plain blur stays: `data-liquid` tells it.
 */
export interface LiquidShape {
  /** How wide the curved edge is, in px. */
  rim: number
  /** The most a point is moved, in px. */
  bend: number
  /** Blur of the flat middle: what makes the words on it readable. */
  blur: number
}

const GLASS = 1.5

/** How far a ray is moved by the rim, 0 at its inner end and 1 at the edge. */
export function bendAt(depth: number): number {
  if (depth >= 1) return 0
  // A squircle's profile: flat where it meets the middle, steep at the edge.
  const x = 1 - Math.max(depth, 0.02)
  const slope = x ** 3 / (1 - x ** 4) ** 0.75
  const incoming = Math.atan(slope)
  const inside = Math.asin(Math.sin(incoming) / GLASS)
  return Math.min(1, Math.tan(incoming - inside) / MOST)
}
/** The bend of a ray that comes in level: the limit of the one above. */
const MOST = Math.tan(Math.PI / 2 - Math.asin(1 / GLASS))

/**
 * The map: red and green say where each point looks (0.5 is straight behind it), blue how
 * much of the rim it is.
 */
export function liquidMap(
  width: number,
  height: number,
  radius: number,
  rim: number,
): Uint8ClampedArray<ArrayBuffer> {
  const map = new Uint8ClampedArray(width * height * 4)
  const r = Math.min(radius, width / 2, height / 2)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      // Distance to the edge of a rounded box, and the way out.
      const px = x + 0.5 - width / 2
      const py = y + 0.5 - height / 2
      const qx = Math.abs(px) - (width / 2 - r)
      const qy = Math.abs(py) - (height / 2 - r)
      const ox = Math.max(qx, 0)
      const oy = Math.max(qy, 0)
      const out = Math.hypot(ox, oy)
      const inside = r - out - Math.min(Math.max(qx, qy), 0)
      const corner = out > 0
      const nx = (corner ? ox / out : qx > qy ? 1 : 0) * Math.sign(px)
      const ny = (corner ? oy / out : qx > qy ? 0 : 1) * Math.sign(py)
      const depth = inside / rim
      const bend = inside < 0 ? 0 : bendAt(depth)
      const at = (y * width + x) * 4
      map[at] = 127.5 - nx * bend * 127.5
      map[at + 1] = 127.5 - ny * bend * 127.5
      map[at + 2] = 255 * Math.min(1, Math.max(0, 1 - depth)) ** 0.5
      map[at + 3] = 255
    }
  }
  return map
}

const canBend = () =>
  typeof CSS !== 'undefined' &&
  'userAgentData' in navigator &&
  CSS.supports('backdrop-filter', 'url(#a)') &&
  !window.matchMedia('(prefers-reduced-transparency: reduce)').matches

let count = 0

/** Gives the element its own lens, and a new one when its size changes. */
export function useLiquid(
  ref: RefObject<HTMLElement | null>,
  { rim, bend, blur }: LiquidShape,
): void {
  useEffect(() => {
    const element = ref.current
    if (!element || typeof ResizeObserver === 'undefined' || !canBend()) return
    const id = `liquid-${++count}`
    const holder = document.createElement('div')
    // Not `hidden`: a filter in a box that is not drawn is not drawn either.
    holder.className = 'liquid-filter'
    holder.setAttribute('aria-hidden', 'true')
    document.body.append(holder)
    let drawn = ''

    const draw = () => {
      const width = Math.round(element.offsetWidth)
      const height = Math.round(element.offsetHeight)
      if (!width || !height || drawn === `${width} ${height}`) return
      drawn = `${width} ${height}`
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      const context = canvas.getContext('2d')
      if (!context) return
      const radius = parseFloat(getComputedStyle(element).borderTopLeftRadius) || 0
      context.putImageData(
        new ImageData(liquidMap(width, height, radius, rim), width, height),
        0,
        0,
      )
      // The bent page, sharp on the rim and soft in the middle.
      holder.innerHTML = `<svg width="0" height="0"><filter id="${id}" x="0" y="0" width="${width}" height="${height}" filterUnits="userSpaceOnUse" primitiveUnits="userSpaceOnUse" color-interpolation-filters="sRGB">
<feImage href="${canvas.toDataURL()}" x="0" y="0" width="${width}" height="${height}" preserveAspectRatio="none" result="map"/>
<feDisplacementMap in="SourceGraphic" in2="map" scale="${bend * 2}" xChannelSelector="R" yChannelSelector="G" result="bent"/>
<feGaussianBlur in="bent" stdDeviation="${blur}" result="soft"/>
<feColorMatrix in="map" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 1 0 0" result="rim"/>
<feComposite in="bent" in2="rim" operator="in" result="edge"/>
<feMerge><feMergeNode in="soft"/><feMergeNode in="edge"/></feMerge></filter></svg>`
      element.style.setProperty('--liquid', `url(#${id})`)
      element.dataset.liquid = 'on'
    }
    draw()
    const sizes = new ResizeObserver(draw)
    sizes.observe(element)
    return () => {
      sizes.disconnect()
      holder.remove()
      element.style.removeProperty('--liquid')
      delete element.dataset.liquid
    }
  }, [ref, rim, bend, blur])
}
