import { Facet } from '@codemirror/state'

/** What a link or an attachment leads to. Two that fit are said, never chosen between. */
export type Found =
  | { status: 'found'; path: string }
  | { status: 'ambiguous'; candidates: string[] }
  | { status: 'missing' }

/** One page of a PDF, drawn by this computer. `url` is a blob's: whoever asked lets it go. */
export interface PageImage {
  url: string
  pages: number
}

/**
 * All the page of a note knows of what is outside it. The extensions read it from the
 * state, so none of them knows about React, the folder or the server.
 */
export interface NoteEnv {
  /** The note's own path. */
  path: string
  /** `[[target]]`, right now. */
  link(target: string): Found
  /** `![[target]]` and `![](target)`: a file, looked for beside the note first. */
  file(target: string): Promise<Found>
  read(path: string): Promise<Blob>
  /** Null where nobody draws PDFs. */
  page(path: string, page: number, width: number): Promise<PageImage | null>
  /** `[[target]]`, or an address of the web. */
  follow(target: string): void
  /** With the program this computer uses for it; null where that cannot be done. */
  openOutside: ((path: string) => void) | null
  reveal: ((path: string) => void) | null
  /** Keep files next to the note. Answers what to write in it for each one that was kept. */
  attach(files: readonly File[]): Promise<string[]>
  /** To choose from after `[[`. */
  targets(): Target[]
}

export interface Target {
  label: string
  detail?: string
  kind: 'note' | 'file'
  /** What its file is called, when that is not what it says. */
  name?: string
  /** What to write between the brackets for it to be this one and no other. */
  link(): string
}

const nowhere: NoteEnv = {
  path: '',
  link: () => ({ status: 'missing' }),
  file: async () => ({ status: 'missing' }),
  read: async () => new Blob(),
  page: async () => null,
  follow: () => {},
  openOutside: null,
  reveal: null,
  attach: async () => [],
  targets: () => [],
}

export const noteEnv = Facet.define<NoteEnv, NoteEnv>({
  combine: (values) => values[0] ?? nowhere,
})

/** Only to be read: links are followed with one click and nothing has handles. */
export const reading = Facet.define<boolean, boolean>({
  combine: (values) => values[0] ?? false,
})
