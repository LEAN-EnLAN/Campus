import {
  existsSync,
  mkdtempSync,
  mkdirSync,
  rmSync,
  writeFileSync,
  readFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { nativeFileSymlinksAvailable, symlinkSync } from '../../../tests/support/real-links'

import { nodeFileSystem } from './node-fs'
import { VaultRepository, VaultConflictError } from './vault-repository'

/**
 * VAULT-001/002/003 against a real filesystem.
 *
 * These use real temp directories and real symlinks on purpose. A mocked
 * filesystem would agree with whatever the implementation believes, and the
 * whole point of this layer is that the filesystem does NOT agree with strings.
 */

let root: string
let outside: string
let repo: VaultRepository

beforeEach(() => {
  const base = mkdtempSync(join(tmpdir(), 'campus-vault-'))
  root = join(base, 'Campus')
  outside = join(base, 'outside')
  mkdirSync(join(root, 'Materias'), { recursive: true })
  mkdirSync(outside, { recursive: true })
  writeFileSync(join(outside, 'secret.txt'), 'not yours\n')
  repo = new VaultRepository(nodeFileSystem, root)
})

afterEach(() => {
  rmSync(join(root, '..'), { recursive: true, force: true })
})

describe('resolve — the boundary a string cannot enforce', () => {
  it('accepts an ordinary path inside the vault', async () => {
    const r = await repo.resolve('Materias/nota.md')
    expect(r.ok).toBe(true)
  })

  it('rejects traversal before touching the filesystem', async () => {
    const r = await repo.resolve('Materias/../../etc/passwd')
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.reason).toMatch(/traversal/i)
  })

  it.skipIf(!nativeFileSymlinksAvailable)(
    'refuses to follow a symlink that points outside the vault',
    async () => {
      symlinkSync(join(outside, 'secret.txt'), join(root, 'Materias', 'leak.md'))
      const r = await repo.resolve('Materias/leak.md')
      expect(r.ok).toBe(false)
      if (!r.ok) expect(r.reason).toMatch(/outside the vault/i)
    },
  )

  it.skipIf(!nativeFileSymlinksAvailable)(
    'refuses a DANGLING symlink that points outside the vault',
    async () => {
      // The bug this exists to prevent: existence checks follow symlinks, so a
      // link whose target does not exist reports "absent", resolution gets
      // skipped, and the literal in-vault path sails through. The target can be
      // created a second later, and the intent was already outside.
      symlinkSync(
        join(outside, 'does-not-exist-yet.txt'),
        join(root, 'Materias', 'future-leak.md'),
      )
      const r = await repo.resolve('Materias/future-leak.md')
      expect(r.ok).toBe(false)
      if (!r.ok) expect(r.reason).toMatch(/outside the vault/i)
    },
  )

  it('refuses a symlinked DIRECTORY that points outside the vault', async () => {
    symlinkSync(outside, join(root, 'Escapada'))
    const r = await repo.resolve('Escapada/secret.txt')
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.reason).toMatch(/outside the vault/i)
  })

  it.skipIf(!nativeFileSymlinksAvailable)(
    'allows a symlink that stays inside the vault',
    async () => {
      // Students do symlink things. Refusing every link would be security theatre
      // that breaks real vaults; the rule is about the destination, not the kind.
      writeFileSync(join(root, 'Materias', 'real.md'), '# real\n')
      symlinkSync(join(root, 'Materias', 'real.md'), join(root, 'Materias', 'alias.md'))
      const r = await repo.resolve('Materias/alias.md')
      expect(r.ok).toBe(true)
    },
  )

  it('rejects a rename target outside the vault', async () => {
    writeFileSync(join(root, 'Materias', 'nota.md'), '# nota\n')
    await expect(repo.rename('Materias/nota.md', '../outside/stolen.md')).rejects.toThrow(
      /traversal|outside/i,
    )
  })
})

describe('writeNote — VAULT-002 atomic, VAULT-003 never silently overwrite', () => {
  it('writes and reads back', async () => {
    await repo.writeNote('Materias/nota.md', '# hola\n', null)
    const read = await repo.readNote('Materias/nota.md')
    expect(read.contents).toBe('# hola\n')
  })

  it('leaves no temporary files behind', async () => {
    await repo.writeNote('Materias/nota.md', '# hola\n', null)
    const entries = await nodeFileSystem.readdir(join(root, 'Materias'))
    expect(entries.map((e) => e.name)).toEqual(['nota.md'])
  })

  it('creates missing parent folders inside the vault', async () => {
    await repo.writeNote('Materias/Arquitectura/clase-01.md', '# pipeline\n', null)
    expect(readFileSync(join(root, 'Materias', 'Arquitectura', 'clase-01.md'), 'utf8')).toBe(
      '# pipeline\n',
    )
  })

  it('refuses to overwrite a file that changed on disk after it was loaded', async () => {
    const target = join(root, 'Materias', 'nota.md')
    await repo.writeNote('Materias/nota.md', 'v1\n', null)
    const loaded = await repo.readNote('Materias/nota.md')

    // Someone else edits it: git checkout, another editor, the student's own mv.
    writeFileSync(target, 'edited elsewhere\n')

    await expect(
      repo.writeNote('Materias/nota.md', 'v2\n', loaded.mtimeMs),
    ).rejects.toBeInstanceOf(VaultConflictError)
    // The decision belongs to the student, so the external edit must survive.
    expect(readFileSync(target, 'utf8')).toBe('edited elsewhere\n')
  })

  it('accepts the write when the file is unchanged since it was loaded', async () => {
    await repo.writeNote('Materias/nota.md', 'v1\n', null)
    const loaded = await repo.readNote('Materias/nota.md')
    await repo.writeNote('Materias/nota.md', 'v2\n', loaded.mtimeMs)
    expect(readFileSync(join(root, 'Materias', 'nota.md'), 'utf8')).toBe('v2\n')
  })

  it('refuses to create a file that appeared while the student was typing', async () => {
    // expectedMtime null means "I believe this is new". If it is not, the other
    // file is somebody's work and must not be clobbered.
    writeFileSync(join(root, 'Materias', 'nota.md'), 'someone else got here first\n')
    await expect(repo.writeNote('Materias/nota.md', 'mine\n', null)).rejects.toBeInstanceOf(
      VaultConflictError,
    )
  })

  it('re-stats rather than trusting the mtime it was handed', async () => {
    // A caller passing a fabricated future mtime must not be able to force a
    // write. The check is against what is on disk right now, not arithmetic.
    await repo.writeNote('Materias/nota.md', 'v1\n', null)
    await expect(
      repo.writeNote('Materias/nota.md', 'v2\n', Date.now() + 60_000),
    ).rejects.toBeInstanceOf(VaultConflictError)
  })
})

// =============================================================================
// Milestone B — FILES-*: the operations the explorer needs, and their safety.
// =============================================================================

describe('rename never silently overwrites (FILES-002)', () => {
  it('refuses when the destination already exists', async () => {
    // POSIX rename() replaces the target atomically — which for a student means
    // "renaming nota.md onto resumen.md deleted my resumen". The filesystem's
    // default is the data-loss bug here.
    await repo.writeNote('Materias/a.md', 'contenido A\n', null)
    await repo.writeNote('Materias/b.md', 'contenido B\n', null)

    await expect(repo.rename('Materias/a.md', 'Materias/b.md')).rejects.toBeInstanceOf(
      VaultConflictError,
    )
    // Both survive, untouched.
    expect(readFileSync(join(root, 'Materias', 'a.md'), 'utf8')).toBe('contenido A\n')
    expect(readFileSync(join(root, 'Materias', 'b.md'), 'utf8')).toBe('contenido B\n')
  })

  it('still renames onto a free name', async () => {
    await repo.writeNote('Materias/a.md', 'x\n', null)
    await repo.rename('Materias/a.md', 'Materias/renombrada.md')
    expect(readFileSync(join(root, 'Materias', 'renombrada.md'), 'utf8')).toBe('x\n')
  })
})

describe('listDir (FILES-001)', () => {
  it('returns entries with kind, hiding .campus internals', async () => {
    await repo.writeNote('Materias/nota.md', '# x\n', null)
    await repo.mkdir('Materias/Arquitectura')
    mkdirSync(join(root, '.campus'), { recursive: true })

    const rootEntries = await repo.listDir('')
    // .campus is Campus's own state, not the student's content. The explorer
    // shows the student THEIR vault.
    expect(rootEntries.map((e) => e.name)).not.toContain('.campus')

    const entries = await repo.listDir('Materias')
    expect(entries.find((e) => e.name === 'nota.md')?.kind).toBe('file')
    expect(entries.find((e) => e.name === 'Arquitectura')?.kind).toBe('dir')
    expect(entries.find((e) => e.name === 'nota.md')?.mtimeMs).toBeTypeOf('number')
  })
})

describe('trash, not unlink (VAULT-005 / FILES-003)', () => {
  it('moves the file into .campus/trash with its original path recorded', async () => {
    await repo.writeNote('Materias/borrame.md', 'importante\n', null)
    const trashed = await repo.trash('Materias/borrame.md')

    expect(existsSync(join(root, 'Materias', 'borrame.md'))).toBe(false)
    // The CONTENT survives inside the vault, restorable by hand with a file
    // manager — the trash is canonical student data, not Campus magic.
    const stored = readFileSync(join(root, trashed.trashedTo), 'utf8')
    expect(stored).toBe('importante\n')
    const meta = JSON.parse(readFileSync(join(root, trashed.trashedTo + '.meta.json'), 'utf8'))
    expect(meta.originalPath).toBe('Materias/borrame.md')
  })

  it('two trashed files with the same name do not clobber each other', async () => {
    await repo.writeNote('a/nota.md', 'primera\n', null)
    await repo.trash('a/nota.md')
    await repo.writeNote('a/nota.md', 'segunda\n', null)
    const second = await repo.trash('a/nota.md')
    // Both bodies exist somewhere under trash.
    const stored = readFileSync(join(root, second.trashedTo), 'utf8')
    expect(stored).toBe('segunda\n')
  })

  it('refuses to trash outside the vault, same as every other operation', async () => {
    await expect(repo.trash('../outside/secret.txt')).rejects.toThrow(/traversal|outside/i)
  })
})

describe('stat (FILES-004)', () => {
  it('answers kind and mtime for a real entry, null for an absent one', async () => {
    await repo.writeNote('Materias/nota.md', 'x\n', null)
    const s = await repo.stat('Materias/nota.md')
    expect(s?.kind).toBe('file')
    expect(s?.mtimeMs).toBeTypeOf('number')
    expect(await repo.stat('Materias/no-existe.md')).toBeNull()
  })
})

describe('only text is a note', () => {
  const bytes = (text: string) => Buffer.from(text, 'latin1')
  const file = (name: string) => join(root, name)

  it.each([
    ['falso.md', bytes('%PDF-1.7\n%\xe2\xe3\xcf\xd3\0')],
    ['latin1.txt', bytes('canci\xf3n')],
    ['nulo.md', bytes('a\0b')],
  ])('%s is neither read nor written over', async (name, contents) => {
    writeFileSync(file(name), contents)
    const { mtimeMs } = (await repo.stat(name))!
    await expect(repo.readNote(name)).rejects.toMatchObject({ code: 'not_text' })
    await expect(repo.writeNote(name, 'x', mtimeMs)).rejects.toMatchObject({ code: 'not_text' })
    expect(readFileSync(file(name)).equals(contents)).toBe(true)
  })

  it('a document is never written, whatever is inside, nor created', async () => {
    writeFileSync(file('a.pdf'), 'texto')
    const { mtimeMs } = (await repo.stat('a.pdf'))!
    for (const [name, expected] of [
      ['a.pdf', mtimeMs],
      ['nuevo.docx', null],
    ] as const) {
      await expect(repo.writeNote(name, 'x', expected)).rejects.toMatchObject({
        code: 'not_text',
      })
    }
    await expect(repo.writeNote('n.md', 'a\0b', null)).rejects.toMatchObject({
      code: 'not_text',
    })
    expect(readFileSync(file('a.pdf'), 'utf8')).toBe('texto')
    expect([existsSync(file('nuevo.docx')), existsSync(file('n.md'))]).toEqual([false, false])
  })

  it.skipIf(!nativeFileSymlinksAvailable)(
    'nor through a link that calls it a note',
    async () => {
      writeFileSync(file('a.pdf'), 'texto')
      symlinkSync(file('a.pdf'), file('nota.md'))
      const { mtimeMs } = (await repo.stat('a.pdf'))!
      await expect(repo.writeNote('nota.md', 'x', mtimeMs)).rejects.toMatchObject({
        code: 'not_text',
      })
      expect(readFileSync(file('a.pdf'), 'utf8')).toBe('texto')
    },
  )

  it('BOM and line endings come back as they were, and the write says its mtime', async () => {
    const contents = bytes('\xef\xbb\xbf# Hola\r\nuno\ndos\r\n')
    writeFileSync(file('n.md'), contents)
    const note = await repo.readNote('n.md')
    const written = await repo.writeNote('n.md', note.contents, note.mtimeMs)
    expect(readFileSync(file('n.md')).equals(contents)).toBe(true)
    expect(written.mtimeMs).toBe((await repo.stat('n.md'))!.mtimeMs)
  })
})
