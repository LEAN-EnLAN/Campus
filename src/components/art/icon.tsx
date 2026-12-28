import { useId } from 'react'

import selected from './active.webp'
import resting from './icons.webp'

// The two ImageGen sheets have independent optical centers. Each entry locates
// the same glyph in both originals, in pixels, before scaling to a 24-unit box.
const centers = {
  hoy: [162, 186, 158, 191],
  finales: [436, 194, 431, 197],
  carrera: [695, 190, 682, 197],
  materias: [964, 193, 954, 199],
  notas: [161, 477, 158, 454],
  calendario: [429, 477, 427, 448],
  material: [693, 477, 689, 453],
  ajustes: [959, 477, 955, 452],
  agente: [158, 754, 157, 719],
  microfono: [429, 747, 427, 715],
  buscar: [690, 747, 678, 716],
  agregar: [961, 748, 954, 718],
  enviar: [155, 1008, 158, 976],
  detener: [425, 1008, 426, 975],
  jugar: [695, 1008, 681, 972],
  pausa: [960, 1007, 953, 977],
  listo: [156, 1262, 154, 1233],
  noche: [423, 1263, 426, 1233],
  foco: [688, 1261, 677, 1230],
  aprender: [960, 1262, 953, 1232],
} as const

export type ArtIconName = keyof typeof centers

export function ArtIcon({
  name,
  active = false,
  className,
}: {
  name: ArtIconName
  active?: boolean
  className?: string
}) {
  const id = useId()
  const [x, y, selectedX, selectedY] = centers[name]
  return (
    <svg
      aria-hidden="true"
      className={`art-icon art-${name} ${className ?? ''}`}
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="currentColor"
    >
      <defs>
        <mask
          id={id}
          style={{ maskType: 'alpha' }}
          x="0"
          y="0"
          width="24"
          height="24"
          maskUnits="userSpaceOnUse"
        >
          <image
            href={active ? selected : resting}
            width="112.2"
            height="140.2"
            x={12 - (active ? selectedX : x) / 10}
            y={12 - (active ? selectedY : y) / 10}
          />
        </mask>
      </defs>
      <rect className="art-glyph" width="24" height="24" mask={`url(#${id})`} />
    </svg>
  )
}
