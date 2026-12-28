/**
 * Lucide's icons for what CodeMirror draws by itself, where there is no React: the same
 * ones the rest of the app uses, asked to the same package.
 */
import type { LucideIcon } from 'lucide-react'

const SVG = 'http://www.w3.org/2000/svg'

/** What an icon of the package is made of, read from the element it answers with. */
export function iconOf(Icon: LucideIcon): SVGSVGElement {
  const svg = document.createElementNS(SVG, 'svg')
  for (const [name, value] of Object.entries({
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': '2',
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    'aria-hidden': 'true',
  }))
    svg.setAttribute(name, value)
  for (const [tag, attributes] of nodesOf(Icon)) {
    const part = document.createElementNS(SVG, tag)
    for (const [name, value] of Object.entries(attributes))
      if (name !== 'key') part.setAttribute(name, String(value))
    svg.append(part)
  }
  return svg
}

type IconNode = [string, Record<string, string | number>][]
interface Rendered {
  props: { iconNode?: IconNode }
}
const nodesOf = (Icon: LucideIcon): IconNode => {
  // `forwardRef((props, ref) => createElement(Icon, { iconNode, … }))`: no hooks in it.
  const { render } = Icon as unknown as { render(props: object, ref: null): Rendered }
  return render({}, null).props.iconNode ?? []
}

export function button(Icon: LucideIcon, name: string, onPress: () => void) {
  const el = document.createElement('button')
  el.type = 'button'
  el.title = name
  el.setAttribute('aria-label', name)
  el.append(iconOf(Icon))
  // The focus stays in the text, and so does what is selected.
  el.addEventListener('mousedown', (event) => event.preventDefault())
  el.addEventListener('click', (event) => {
    event.preventDefault()
    onPress()
  })
  return el
}
