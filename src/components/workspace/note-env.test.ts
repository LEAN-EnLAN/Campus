import { afterEach, describe, expect, it, vi } from 'vitest'

import { ensureSessionIndex, sessionFor } from '@/lib/knowledge/session-index'

import { FakeDisk } from '../../../tests/support/fake-disk'
import { findFile, noteEnvFor } from './note-env'
import { readLook } from './note-look'

vi.mock('@/lib/sources/client', () => ({ pageOf: vi.fn(), revealSource: vi.fn() }))

describe('the file a note names', () => {
  const paths = ['Mat/Adjuntos/foto.png', 'Adjuntos/foto.png', 'Fís/apunte.pdf', 'plan.pdf']

  it('is the nearest one', () => {
    expect(findFile(paths, 'Mat/a.md', 'foto.png')).toEqual({ status: 'found', path: paths[0] })
    expect(findFile(paths, 'a.md', 'foto.png')).toEqual({ status: 'found', path: paths[1] })
    expect(findFile(paths, 'Mat/a.md', 'plan.pdf')).toEqual({
      status: 'found',
      path: 'plan.pdf',
    })
  })

  it('may be anywhere, when there is only one', () => {
    expect(findFile(paths, 'Mat/a.md', 'APUNTE.pdf')).toEqual({
      status: 'found',
      path: paths[2],
    })
  })

  it('is never guessed between two', () => {
    expect(findFile(paths, 'Fís/a.md', 'foto.png')).toEqual({
      status: 'ambiguous',
      candidates: [paths[0], paths[1]],
    })
    expect(findFile(paths, 'a.md', 'otra.png')).toEqual({ status: 'missing' })
  })

  it('is the same with its accents written the other way', () => {
    const disk = ['Adjuntos/pizarrón.png'.normalize('NFD')]
    expect(findFile(disk, 'a.md', 'pizarrón.png'.normalize('NFC')).status).toBe('found')
  })
})

describe('attaching', () => {
  afterEach(() => vi.useRealTimers())

  const world = (disk: FakeDisk) => {
    const files = disk.access()
    const session = sessionFor(files)
    const problems: string[] = []
    const env = noteEnvFor('Mat/a.md', {
      files,
      follow: () => {},
      openOutside: () => {},
      onAdded: (path, size) => session.added(path, { size, mtimeMs: 1 }),
      onProblem: (message) => problems.push(message),
    })
    return { env, problems }
  }

  it('never goes over a file, known or not', async () => {
    const disk = new FakeDisk()
    disk.put('Mat/Adjuntos/foto.png', 'de otro programa')
    const { env, problems } = world(disk)
    const photo = () => new File(['mía'], 'foto.png', { type: 'image/png' })
    expect(await env.attach([photo(), photo()])).toEqual(['![[foto 2.png]]', '![[foto 3.png]]'])
    expect(disk.contents('Mat/Adjuntos/foto.png')).toBe('de otro programa')
    expect(problems).toEqual([])
  })

  it('gives a pasted picture the name of its moment', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 7, 14, 9, 5) })
    const { env } = world(new FakeDisk())
    expect(await env.attach([new File(['x'], 'image.png', { type: 'image/png' })])).toEqual([
      '![[Imagen 2026-08-14 09.05.png]]',
    ])
  })
})

describe('what is written to link', () => {
  it('leads to the one that was chosen, among others with its name', async () => {
    const disk = new FakeDisk()
    disk.put('Mat/a.md', 'x')
    disk.put('Mat/Unidad 1.md', '# Límites\n')
    disk.put('Fís/Unidad 1.md', '# Vectores\n')
    disk.put('Fís/b.md', '# Repaso\n')
    disk.put('Quí/b.md', '# Repaso\n')
    const files = disk.access()
    await ensureSessionIndex(files)
    const session = sessionFor(files)
    for (const path of ['Adjuntos/foto.png', 'Mat/Adjuntos/foto.png'])
      session.added(path, { size: 1, mtimeMs: 1 })
    const env = noteEnvFor('Mat/a.md', {
      files,
      follow: () => {},
      openOutside: () => {},
      onAdded: () => {},
      onProblem: () => {},
    })
    const links = env.targets().map((target) => target.link())
    expect(links.sort()).toEqual(
      ['Límites', 'Vectores', 'Fís/b', 'Quí/b', 'a', 'Adjuntos/foto.png', 'foto.png'].sort(),
    )
    for (const link of links.filter((each) => !each.endsWith('png')))
      expect(env.link(link).status).toBe('found')
  })
})

describe('the look of the sheet', () => {
  it('is only ever one of the ones there are', () => {
    const first = { letter: 'sans', size: 'm', width: 'narrow', paper: 'plain' }
    expect(readLook(null)).toEqual(first)
    expect(readLook('{roto')).toEqual(first)
    expect(readLook('{"paper":"lines","size":"xxl"}')).toEqual({ ...first, paper: 'lines' })
  })
})
