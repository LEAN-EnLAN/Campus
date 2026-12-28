import {
  BookMarked,
  CircleHelp,
  Info,
  Lightbulb,
  ListChecks,
  Sigma,
  TriangleAlert,
  type LucideIcon,
} from 'lucide-react'

export type CalloutTone = 'accent' | 'blue' | 'green' | 'amber' | 'violet'

export interface Callout {
  /** What is written in the note: `> [!definición]`. */
  kind: string
  label: string
  tone: CalloutTone
  Icon: LucideIcon
}

/** The boxes of a notebook. Obsidian's names work too, so a note from there looks right. */
export const CALLOUTS: readonly Callout[] = [
  { kind: 'definición', label: 'Definición', tone: 'violet', Icon: BookMarked },
  { kind: 'teorema', label: 'Teorema', tone: 'blue', Icon: Sigma },
  { kind: 'ejemplo', label: 'Ejemplo', tone: 'green', Icon: ListChecks },
  { kind: 'importante', label: 'Importante', tone: 'amber', Icon: TriangleAlert },
  { kind: 'idea', label: 'Idea', tone: 'accent', Icon: Lightbulb },
  { kind: 'pregunta', label: 'Pregunta', tone: 'blue', Icon: CircleHelp },
]
const NOTE: Callout = { kind: 'nota', label: 'Nota', tone: 'blue', Icon: Info }

const SAME: Record<string, string> = {
  definicion: 'definición',
  definition: 'definición',
  abstract: 'definición',
  theorem: 'teorema',
  example: 'ejemplo',
  success: 'ejemplo',
  important: 'importante',
  warning: 'importante',
  caution: 'importante',
  danger: 'importante',
  ojo: 'importante',
  tip: 'idea',
  hint: 'idea',
  question: 'pregunta',
  help: 'pregunta',
  faq: 'pregunta',
}

export function calloutOf(kind: string): Callout {
  const said = kind.toLowerCase()
  return CALLOUTS.find((each) => each.kind === (SAME[said] ?? said)) ?? NOTE
}
