/** Where a card goes when it grows out of something on the screen. Pure. */

type Box = Pick<DOMRect, 'left' | 'right' | 'top' | 'bottom'>
interface Size {
  width: number
  height: number
}

const GAP = 10
const EDGE = 12
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(value, max))

/**
 * Beside it (right, then left), else under it, else over it; always whole inside the
 * window. `origin` is the middle of the anchor seen from the card: it grows from there.
 */
export function anchoredPlace(anchor: Box, card: Size, view: Size) {
  const maxLeft = Math.max(EDGE, view.width - EDGE - card.width)
  const maxTop = Math.max(EDGE, view.height - EDGE - card.height)
  const middle = { x: (anchor.left + anchor.right) / 2, y: (anchor.top + anchor.bottom) / 2 }
  const right = anchor.right + GAP
  const left = anchor.left - GAP - card.width
  const beside = right <= maxLeft ? right : left >= EDGE ? left : null

  const x = beside ?? clamp(middle.x - card.width / 2, EDGE, maxLeft)
  const under = anchor.bottom + GAP
  const y = clamp(
    beside !== null
      ? middle.y - Math.min(card.height / 2, 56)
      : under <= maxTop
        ? under
        : anchor.top - GAP - card.height,
    EDGE,
    maxTop,
  )
  return { left: x, top: y, origin: `${middle.x - x}px ${middle.y - y}px` }
}
