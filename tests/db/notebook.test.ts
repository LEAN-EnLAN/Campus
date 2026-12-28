import { mkdirSync, mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { addGoal, EMPTY_STUDY, setPreferences } from '@/domain/study-data'
import { ATTACHMENT_MAX_BYTES, createCloudFiles } from '@/lib/backends/cloud-files'
import { createSupabaseBackend } from '@/lib/backends/supabase-backend'
import { readTrash } from '@/lib/files/trash'
import { walkFiles } from '@/lib/files/walk'
import { VaultConflictError, VaultError } from '@/lib/vault/errors'
import { nodeFileSystem } from '@/lib/vault/node-fs'
import type { VaultAccess } from '@/lib/vault/vault-access'
import { VaultRepository } from '@/lib/vault/vault-repository'

/**
 * The study plan and the notebook of an account, against the real local stack.
 *
 * Three questions: does the notebook answer what a folder answers, refusal by refusal;
 * can anybody else touch it; and do two devices at once keep what both wrote.
 *
 * Requires the local stack: `pnpm db:start && pnpm db:reset`.
 */

const SUPABASE_URL = process.env.SUPABASE_URL ?? 'http://127.0.0.1:54321'
const ANON_KEY = process.env.SUPABASE_ANON_KEY ?? ''
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY ?? ''

const connect = (key: string) =>
  createClient(SUPABASE_URL, key, { auth: { persistSession: false, autoRefreshToken: false } })

interface TestUser {
  id: string
  email: string
  client: SupabaseClient
}
const PASSWORD = 'campus-notebook-123'
const made: string[] = []
async function createUser(label: string): Promise<TestUser> {
  const client = connect(ANON_KEY)
  const email = `${label}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@campus.test`
  const { data, error } = await client.auth.signUp({ email, password: PASSWORD })
  if (error || !data.user) throw new Error(`signUp(${label}) failed: ${error?.message}`)
  made.push(data.user.id)
  return { id: data.user.id, email, client }
}
/** The same student on another device. */
async function alsoOn(user: TestUser): Promise<SupabaseClient> {
  const client = connect(ANON_KEY)
  const { error } = await client.auth.signInWithPassword({
    email: user.email,
    password: PASSWORD,
  })
  if (error) throw new Error(`signIn failed: ${error.message}`)
  return client
}

const admin = connect(SERVICE_KEY)
let a: TestUser
let b: TestUser
let root: string

beforeAll(async () => {
  if (!ANON_KEY) throw new Error('Run these through `pnpm test:db`.')
  a = await createUser('notebook-a')
  b = await createUser('notebook-b')
  root = join(mkdtempSync(join(realpathSync(tmpdir()), 'campus-notebook-')), 'Campus')
  mkdirSync(root, { recursive: true })
}, 60_000)

afterAll(async () => {
  rmSync(join(root, '..'), { recursive: true, force: true })
  for (const id of made) {
    const { data } = await admin.storage.from('notes').list(id)
    if (data?.length)
      await admin.storage.from('notes').remove(data.map((one) => `${id}/${one.name}`))
    await admin.auth.admin.deleteUser(id)
  }
})

const png = (bytes = 16) => new Blob([new Uint8Array(bytes).fill(200)], { type: 'image/png' })
const codeOf = async (work: Promise<unknown>) => {
  try {
    await work
    return 'ok'
  } catch (cause) {
    if (!(cause instanceof VaultError)) throw cause
    return cause.code
  }
}

describe('the notebook answers what a folder answers', () => {
  let places: { name: string; open: () => VaultAccess }[]
  beforeAll(() => {
    places = [
      { name: 'folder', open: () => new VaultRepository(nodeFileSystem, root) },
      { name: 'account', open: () => createCloudFiles(a.id, a.client) },
    ]
  })
  const both = async (check: (open: () => VaultAccess, name: string) => Promise<void>) => {
    for (const { name, open } of places) await check(open, name)
  }

  it('keeps a note byte for byte, and another device reads it', () =>
    both(async (open, name) => {
      const text = "---\ntags: [uno]\n---\n\n# Ñandú 🪶\r\n\n`\\` y %_ y 'comillas'\n"
      const saved = await open().writeNote('Álgebra/Clase 1.md', text, null)
      const read = await open().readNote('Álgebra/Clase 1.md')
      expect(read.contents, name).toBe(text)
      expect(read.mtimeMs, name).toBe(saved!.mtimeMs)
      expect(await open().stat('Álgebra'), name).toMatchObject({ kind: 'dir' })
      expect(await open().stat('Álgebra/Clase 1.md'), name).toEqual({
        kind: 'file',
        mtimeMs: read.mtimeMs,
        size: new TextEncoder().encode(text).length,
      })
    }))

  it('refuses a save over what somebody else wrote, and says which refusal it is', () =>
    both(async (open, name) => {
      const files = open()
      const { mtimeMs } = await files.readNote('Álgebra/Clase 1.md')
      const mine = await files.writeNote('Álgebra/Clase 1.md', 'mío', mtimeMs)
      expect(mine!.mtimeMs, name).not.toBe(mtimeMs)
      const late = files.writeNote('Álgebra/Clase 1.md', 'tarde', mtimeMs)
      await expect(late, name).rejects.toBeInstanceOf(VaultConflictError)
      const refusals = await Promise.all(
        [
          files.writeNote('Álgebra/Clase 1.md', 'tarde', mtimeMs),
          files.writeNote('Álgebra/Clase 1.md', 'otra', null),
          files.writeNote('No está.md', 'x', 123),
          files.readNote('No está.md'),
          files.listDir('No está'),
          files.trash('No está.md'),
          files.rename('No está.md', 'Otra.md'),
          files.readNote('../afuera.md'),
          files.writeNote('foto.png', 'x', null),
          files.mkdir('CON'),
        ].map(codeOf),
      )
      expect(refusals, name).toEqual([
        'conflict_changed',
        'already_exists',
        'conflict_missing',
        'not_found',
        'not_found',
        'not_found',
        'not_found',
        'path_traversal',
        'not_text',
        'name_reserved',
      ])
      expect((await files.readNote('Álgebra/Clase 1.md')).contents, name).toBe('mío')
    }))

  it('moves a folder with all that is in it, and never over something', () =>
    both(async (open, name) => {
      const files = open()
      await files.mkdir('Física/Labo')
      await files.mkdir('Física/Labo')
      await files.writeNote('Física/Labo/Informe.md', 'uno', null)
      await files.addFile('Física/Labo/curva.png', png())
      await files.writeNote('Física II.md', 'no es de esa carpeta', null)

      expect(await codeOf(files.rename('Física', 'Álgebra')), name).toBe('destination_exists')
      await files.rename('Física', 'Cuatri 2/Física I')
      expect((await files.readNote('Cuatri 2/Física I/Labo/Informe.md')).contents, name).toBe(
        'uno',
      )
      expect(await files.stat('Física'), name).toBeNull()
      expect(await files.stat('Física II.md'), name).not.toBeNull()
      const bytes = await files.readFile('Cuatri 2/Física I/Labo/curva.png')
      expect(new Uint8Array(await bytes.arrayBuffer()), name).toEqual(
        new Uint8Array(16).fill(200),
      )
    }))

  it('attaches a file once, and a note is never a picture', () =>
    both(async (open, name) => {
      const files = open()
      await files.addFile('Adjuntos/foto.png', png(40))
      expect(await codeOf(files.addFile('Adjuntos/foto.png', png())), name).toBe(
        'already_exists',
      )
      expect((await files.readFile('Adjuntos/foto.png')).size, name).toBe(40)
      // A note that is attached is a note.
      await files.addFile('Adjuntos/apunte.md', new Blob(['# Hola\n']))
      expect((await files.readNote('Adjuntos/apunte.md')).contents, name).toBe('# Hola\n')
    }))

  it('throws away and brings back, two of the same name too', () =>
    both(async (open, name) => {
      const files = open()
      await files.writeNote('Borrador.md', 'primero', null)
      const first = await files.trash('Borrador.md')
      await files.writeNote('Borrador.md', 'segundo', null)
      const second = await files.trash('Borrador.md')
      expect(first.trashedTo, name).not.toBe(second.trashedTo)
      expect(await files.stat('Borrador.md'), name).toBeNull()
      await files.rename(first.trashedTo, 'Borrador.md')
      expect((await files.readNote('Borrador.md')).contents, name).toBe('primero')

      const folder = await files.trash('Cuatri 2')
      expect(await files.stat('Cuatri 2/Física I/Labo/Informe.md'), name).toBeNull()
      await files.rename(folder.trashedTo, 'Cuatri 2')
      expect(await files.stat('Cuatri 2/Física I/Labo/Informe.md'), name).not.toBeNull()
    }))

  it('the trash says what is in it and where it was, and lets it go', () =>
    both(async (open, name) => {
      const files = open()
      const before = (await readTrash(files)).length
      const start = Date.now()
      await files.writeNote('Papelera/Uno.md', 'uno', null)
      await files.writeNote('Papelera/Adentro/Dos.md', 'dos', null)
      const note = await files.trash('Papelera/Uno.md')
      const folder = await files.trash('Papelera/Adentro')
      const inside = (await readTrash(files)).slice(0, 2)
      expect(inside.map(({ from, kind }) => [from, kind]).sort(), name).toEqual([
        ['Papelera/Adentro', 'dir'],
        ['Papelera/Uno.md', 'file'],
      ])
      for (const { at } of inside) expect(Math.abs(at - start), name).toBeLessThan(60_000)

      await files.rename(note.trashedTo, 'Papelera/Uno.md')
      expect(
        (await readTrash(files)).map((thing) => thing.place),
        name,
      ).not.toContain(note.trashedTo)
      await files.rename(folder.trashedTo, 'Papelera/Adentro')
      expect((await files.readNote('Papelera/Adentro/Dos.md')).contents, name).toBe('dos')
      expect(await readTrash(files), name).toHaveLength(before)
      await files.trash('Papelera')
    }))

  it('lists the same tree, folders first, without what Campus keeps for itself', async () => {
    const trees = await Promise.all(places.map(({ open }) => walkFiles(open())))
    const [folder, account] = trees.map(({ dirs, files }) => ({
      dirs,
      files: files.map(({ path, size }) => ({ path, size })),
    }))
    expect(account).toEqual(folder)
    expect(folder!.files.length).toBeGreaterThan(5)
    for (const { name, open } of places)
      expect(
        (await open().listDir('')).map((one) => [one.kind, one.name]),
        name,
      ).toEqual([
        ['dir', 'Adjuntos'],
        ['dir', 'Álgebra'],
        ['dir', 'Cuatri 2'],
        ['file', 'Borrador.md'],
        ['file', 'Física II.md'],
      ])
  })
})

describe('an account’s own limits', () => {
  it('says that a file is too big before sending it', async () => {
    const big = { size: ATTACHMENT_MAX_BYTES + 1, type: 'video/mp4' } as Blob
    expect(await codeOf(createCloudFiles(a.id, a.client).addFile('clase.mp4', big))).toBe(
      'too_large',
    )
  })

  it('leaves no object behind when the notebook refuses the file', async () => {
    const files = createCloudFiles(a.id, a.client)
    const before = (await admin.storage.from('notes').list(a.id)).data!.length
    expect(await codeOf(files.addFile('Adjuntos/foto.png', png()))).toBe('already_exists')
    expect((await admin.storage.from('notes').list(a.id)).data).toHaveLength(before)
  })

  it('never serves back a page or a script as one', async () => {
    const files = createCloudFiles(a.id, a.client)
    await files.addFile('trampa.exe', new Blob(['<script>1</script>'], { type: 'text/html' }))
    expect((await files.readFile('trampa.exe')).type).toBe('application/octet-stream')
    await files.trash('trampa.exe')
  })

  it('reads more notes than fit in one request', async () => {
    const files = createCloudFiles(a.id, a.client)
    const names = Array.from({ length: 130 }, (_, i) => `Muchas/${i}.md`)
    await files.mkdir('Muchas')
    await Promise.all(names.map((name) => files.writeNote(name, `soy ${name}`, null)))
    const read = await Promise.all(names.map((name) => files.readNote(name)))
    expect(read.map((note) => note.contents)).toEqual(names.map((name) => `soy ${name}`))
    await files.trash('Muchas')
  })

  it('two devices saving at once: one is written and the other is told', async () => {
    const [one, other] = [a.client, await alsoOn(a)].map((client) =>
      createCloudFiles(a.id, client),
    )
    const start = await one!.writeNote('Juntos.md', 'inicio', null)
    const ends = await Promise.all(
      [one!, other!].map((files, i) =>
        codeOf(files.writeNote('Juntos.md', `dispositivo ${i}`, start!.mtimeMs)),
      ),
    )
    expect([...ends].sort()).toEqual(['conflict_changed', 'ok'])
    expect((await one!.readNote('Juntos.md')).contents).toBe(
      `dispositivo ${ends.indexOf('ok')}`,
    )
  })
})

describe('nobody else’s', () => {
  it('B sees nothing of A, by any way in', async () => {
    const files = createCloudFiles(b.id, b.client)
    expect(await files.listDir('')).toEqual([])
    expect(await codeOf(files.readNote('Juntos.md'))).toBe('not_found')
    const rows = await b.client.from('user_files').select('path').eq('user_id', a.id)
    expect(rows.data).toEqual([])
    const changed = await b.client
      .from('user_files')
      .update({ contents: 'robada' })
      .eq('user_id', a.id)
      .select('path')
    expect(changed.data).toEqual([])
    const gone = await b.client.from('user_files').delete().eq('user_id', a.id).select('path')
    expect(gone.data).toEqual([])
    expect(await codeOf(createCloudFiles(a.id, a.client).readNote('Juntos.md'))).toBe('ok')
  })

  it('B cannot write in A’s name', async () => {
    const row = { user_id: a.id, path: 'x.md', kind: 'note', contents: 'x', modified_ms: 1 }
    expect((await b.client.from('user_files').insert(row)).error?.code).toBe('42501')
    const study = await b.client.from('user_study').insert({ user_id: a.id, data: {} })
    expect(study.error?.code).toBe('42501')
    // Nor hand one of theirs over.
    await createCloudFiles(b.id, b.client).writeNote('mía.md', 'x', null)
    const given = await b.client
      .from('user_files')
      .update({ user_id: a.id })
      .eq('path', 'mía.md')
    expect(given.error?.code).toBe('42501')
  })

  it('B can neither open nor point at what A attached', async () => {
    const { data } = await a.client
      .from('user_files')
      .select('storage_path')
      .eq('path', 'Adjuntos/foto.png')
      .single()
    const place = data!.storage_path as string
    expect((await b.client.storage.from('notes').download(place)).data).toBeNull()
    expect((await b.client.storage.from('notes').list(a.id)).data ?? []).toEqual([])
    const upload = await b.client.storage.from('notes').upload(`${a.id}/x`, png())
    expect(upload.error).not.toBeNull()
    await b.client.storage.from('notes').remove([place])
    expect((await a.client.storage.from('notes').download(place)).error).toBeNull()
    const pointed = await b.client.rpc('files_add', {
      p_path: 'suya.png',
      p_storage_path: place,
      p_mime: 'image/png',
      p_size: 1,
    })
    expect(pointed.error?.code).toBe('23514')
  })

  it('the bucket is private, and a path that climbs is refused by the database too', async () => {
    const { data } = await admin.storage.getBucket('notes')
    expect(data).toMatchObject({ public: false, file_size_limit: ATTACHMENT_MAX_BYTES })
    for (const path of ['../x.md', 'a/../b.md', 'a//b.md', '/a.md', 'a/', '.', 'a\\b.md']) {
      const { error } = await a.client.rpc('files_write_note', {
        p_path: path,
        p_contents: 'x',
        p_expected: null,
      })
      expect(error, path).not.toBeNull()
    }
  })

  it('nobody signed in gets nothing', async () => {
    const anon = connect(ANON_KEY)
    expect((await anon.from('user_files').select('path')).error?.code).toBe('42501')
    expect((await anon.from('user_study').select('data')).error?.code).toBe('42501')
    expect(await codeOf(createCloudFiles(a.id, anon).listDir(''))).toBe('unauthorized')
    expect(await codeOf(createCloudFiles(a.id, anon).writeNote('x.md', 'x', null))).toBe(
      'unauthorized',
    )
  })
})

describe('the study plan of an account', () => {
  it('starts empty and is there on the other device', async () => {
    const here = createSupabaseBackend(a.client)
    expect(await here.study.get()).toEqual(EMPTY_STUDY)
    await here.study.update(setPreferences({ part: 'dusk', ready: true }))
    const there = createSupabaseBackend(await alsoOn(a))
    expect((await there.study.get()).preferences).toMatchObject({ part: 'dusk', ready: true })
  })

  it('ten changes from two devices at once are ten changes', async () => {
    const devices = [a.client, await alsoOn(a)].map((client) => createSupabaseBackend(client))
    const ids = Array.from({ length: 10 }, (_, i) => `meta-${i}`)
    await Promise.all(
      devices.map(async (device, d) => {
        for (const id of ids.filter((_, i) => i % 2 === d))
          await device.study.update(
            addGoal({
              id,
              title: id,
              unit: 'páginas',
              total: 10,
              studyDays: 5,
              startsOn: '2026-12-01',
              dueOn: '2026-12-20',
              subjectId: null,
              createdAt: '2026-12-01T00:00:00.000Z',
            }),
          )
      }),
    )
    const { goals, preferences } = await devices[0]!.study.get()
    expect(goals.map((goal) => goal.id).sort()).toEqual(ids)
    expect(preferences.part).toBe('dusk')
  })

  it('B has their own', async () => {
    expect(await createSupabaseBackend(b.client).study.get()).toEqual(EMPTY_STUDY)
  })
})

describe('deleting the account', () => {
  it('takes the notebook, the study plan and every uploaded file', async () => {
    const c = await createUser('notebook-c')
    const files = createCloudFiles(c.id, c.client)
    const backend = createSupabaseBackend(c.client)
    await files.writeNote('Última.md', 'x', null)
    await files.addFile('Adjuntos/a.png', png())
    await files.trash('Adjuntos/a.png')
    await files.addFile('Adjuntos/b.png', png())
    await backend.study.update(setPreferences({ ready: true }))
    await backend.resources.create({
      kind: 'file',
      title: 'Apunte',
      curriculumSubjectId: null,
      file: new File([new Uint8Array(8)], 'apunte.pdf', { type: 'application/pdf' }),
    })
    expect((await admin.storage.from('notes').list(c.id)).data).toHaveLength(2)

    await backend.account!.delete()
    for (const table of ['user_files', 'user_study', 'resources']) {
      const { count } = await admin
        .from(table)
        .select('*', { count: 'exact', head: true })
        .eq('user_id', c.id)
      expect(count, table).toBe(0)
    }
    expect((await admin.storage.from('notes').list(c.id)).data).toEqual([])
    expect((await admin.storage.from('materials').list(c.id)).data).toEqual([])
  })
})
