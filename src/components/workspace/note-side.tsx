import { syntaxTree } from '@codemirror/language'
import type { EditorState } from '@codemirror/state'
import type { EditorView } from '@codemirror/view'
import {
  AudioLines,
  File,
  FileQuestion,
  FileText,
  Film,
  GraduationCap,
  Image,
  Link2,
  ListTree,
  NotebookText,
  Paperclip,
  type LucideIcon,
} from 'lucide-react'
import { useEffect, useState } from 'react'

import { Button } from '@/components/ui/button'
import { useKnowledge } from '@/lib/knowledge/provider'

import { fileKind, readEmbed, type FileKind } from './editor/embed-source'
import type { Found, NoteEnv } from './editor/env'
import { wikiParts } from './editor/live'
import { folderOf, shownName } from './note-name'

export type SideTab = 'outline' | 'files' | 'links'

const TABS: readonly [SideTab, string, LucideIcon][] = [
  ['outline', 'Esquema', ListTree],
  ['files', 'Material', Paperclip],
  ['links', 'Enlaces', Link2],
]

/** What a note is made of: its titles, the files in it, and who talks about it. */
export function NoteSide({
  tab,
  onTab,
  view,
  version,
  env,
  path,
  readOnly,
  onOpen,
  onAttach,
  onStudy,
}: {
  tab: SideTab
  onTab: (tab: SideTab) => void
  view: EditorView
  /** Changes with the text. */
  version: number
  env: NoteEnv
  path: string
  readOnly: boolean
  onOpen: (path: string) => void
  onAttach: () => void
  onStudy?: (paths: string[]) => void
}) {
  return (
    <aside className="note-side" aria-label="Sobre esta nota">
      <div role="group" aria-label="Qué ver" className="seg note-side-tabs">
        {TABS.map(([value, name, Icon]) => (
          <button
            key={value}
            type="button"
            aria-pressed={tab === value}
            onClick={() => onTab(value)}
          >
            <Icon aria-hidden="true" />
            {name}
          </button>
        ))}
      </div>
      <div className="note-side-body">
        {tab === 'outline' ? (
          <Outline view={view} version={version} />
        ) : tab === 'files' ? (
          <Files
            view={view}
            version={version}
            env={env}
            path={path}
            onAttach={readOnly ? undefined : onAttach}
            onStudy={onStudy}
          />
        ) : (
          <Links path={path} onOpen={onOpen} />
        )}
      </div>
    </aside>
  )
}

const Nothing = ({ children }: { children: string }) => (
  <p className="note-side-empty">{children}</p>
)

function headingsOf(state: EditorState) {
  const found: { level: number; text: string; from: number }[] = []
  syntaxTree(state).iterate({
    enter({ name, from, to }) {
      const level = Number(/^ATXHeading(\d)$/.exec(name)?.[1])
      if (!level) return name === 'Document' || name === 'Blockquote'
      const text = state
        .sliceDoc(from, to)
        .replace(/^#+\s*|\s*#+$/g, '')
        .replace(/[*=~`]{1,3}|\[\[(?:[^\]|]*\|)?|\]\]/g, '')
      if (text) found.push({ level, text, from })
      return false
    },
  })
  return found
}

function Outline({ view, version }: { view: EditorView; version: number }) {
  void version
  const headings = headingsOf(view.state)
  if (headings.length === 0) return <Nothing>Sin títulos todavía.</Nothing>
  const top = Math.min(...headings.map((each) => each.level))
  return (
    <ul>
      {headings.map((heading) => (
        <li key={heading.from}>
          <button
            type="button"
            data-level={heading.level - top}
            onClick={() => goTo(view, heading.from)}
          >
            {heading.text}
          </button>
        </li>
      ))}
    </ul>
  )
}

/** To a line, near the top of the page. */
function goTo(view: EditorView, at: number) {
  const scroller = view.dom.closest('.note-scroll')
  if (!scroller) return
  const top = view.lineBlockAt(at).top + view.documentTop
  scroller.scrollBy({
    top: top - scroller.getBoundingClientRect().top - 32,
    behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
  })
  view.dispatch({ selection: { anchor: view.state.doc.lineAt(at).to } })
}

const ICONS: Partial<Record<FileKind, LucideIcon>> = {
  image: Image,
  pdf: FileText,
  audio: AudioLines,
  video: Film,
}

/** Every file the note shows or names, once. */
function targetsOf(state: EditorState): string[] {
  const found = new Set<string>()
  syntaxTree(state).iterate({
    enter({ name, from, to }) {
      const source =
        name === 'WikiEmbed' || name === 'Image' || name === 'WikiLink'
          ? state.sliceDoc(from, to)
          : null
      if (source === null) return
      const target =
        name === 'WikiLink' ? wikiParts(source).target : (readEmbed(source)?.target ?? '')
      const kind = fileKind(target)
      if (target && kind !== 'web' && kind !== 'note' && /\.\w{2,5}$/.test(target))
        found.add(target)
    },
  })
  return [...found]
}

function Files({
  view,
  version,
  env,
  path,
  onAttach,
  onStudy,
}: {
  view: EditorView
  version: number
  env: NoteEnv
  path: string
  onAttach?: () => void
  onStudy?: (paths: string[]) => void
}) {
  void version
  const targets = targetsOf(view.state).join('\n')
  const [found, setFound] = useState<[string, Found][]>([])
  useEffect(() => {
    let gone = false
    const all = targets ? targets.split('\n') : []
    void Promise.all(
      all.map(async (target) => [target, await env.file(target)] as [string, Found]),
    ).then((next) => {
      if (!gone) setFound(next)
    })
    return () => {
      gone = true
    }
  }, [targets, env])
  const there = found.flatMap(([, file]) => (file.status === 'found' ? [file.path] : []))

  return (
    <>
      {found.length === 0 ? <Nothing>Sin archivos todavía.</Nothing> : null}
      <ul>
        {found.map(([target, file]) => {
          const Icon =
            file.status === 'found' ? (ICONS[fileKind(target)] ?? File) : FileQuestion
          return (
            <li key={target}>
              <button
                type="button"
                data-file={file.status}
                disabled={file.status !== 'found' || !env.openOutside}
                onClick={() => file.status === 'found' && env.openOutside?.(file.path)}
                title={file.status === 'found' ? file.path : undefined}
              >
                <Icon aria-hidden="true" />
                <span>{target.split('/').at(-1)}</span>
              </button>
            </li>
          )
        })}
      </ul>
      <div className="note-side-actions">
        {onAttach && (
          <Button variant="secondary" size="sm" onClick={onAttach}>
            <Paperclip aria-hidden="true" />
            Adjuntar
          </Button>
        )}
        {onStudy && (
          <Button variant="primary" size="sm" onClick={() => onStudy([path, ...there])}>
            <GraduationCap aria-hidden="true" />
            Estudiar con esto
          </Button>
        )}
      </div>
    </>
  )
}

function Links({ path, onOpen }: { path: string; onOpen: (path: string) => void }) {
  const { index, version } = useKnowledge()
  void version
  const mentions = index.backlinks(path)
  if (mentions.length === 0) return <Nothing>Ninguna nota enlaza a esta.</Nothing>
  return (
    <ul>
      {mentions.map((mention) => (
        <li key={mention.sourcePath + mention.snippet}>
          <button type="button" onClick={() => onOpen(mention.sourcePath)}>
            <NotebookText aria-hidden="true" />
            <span>
              <b>{shownName(mention.sourcePath, mention.sourceTitle)}</b>
              <small>{mention.snippet || folderOf(mention.sourcePath)}</small>
            </span>
          </button>
        </li>
      ))}
    </ul>
  )
}
