import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterAll, describe, expect, it } from 'vitest'

import { memoryVaultAccess } from '@/lib/vault/memory-vault-access'
import { nodeFileSystem } from '@/lib/vault/node-fs'
import { VaultRepository } from '@/lib/vault/vault-repository'

import { readTrash } from './trash'

const root = mkdtempSync(join(realpathSync(tmpdir()), 'campus-trash-'))
afterAll(() => rmSync(root, { recursive: true, force: true }))

describe.each([
  ['a folder', () => new VaultRepository(nodeFileSystem, root)],
  ['the demo', () => memoryVaultAccess()],
])('the trash of %s', (_, make) => {
  const files = make()

  it('is empty before anything goes in', async () => {
    expect(await readTrash(files)).toEqual([])
  })

  it('says where each thing was, the last one first, until it goes back', async () => {
    await files.writeNote('Álgebra/Clase 1.md', 'uno', null)
    await files.writeNote('Física/Labo/Informe.md', 'dos', null)
    const note = await files.trash('Álgebra/Clase 1.md')
    await new Promise((resolve) => setTimeout(resolve, 5))
    const folder = await files.trash('Física')

    expect(await readTrash(files)).toMatchObject([
      { place: folder.trashedTo, from: 'Física', kind: 'dir' },
      { place: note.trashedTo, from: 'Álgebra/Clase 1.md', kind: 'file' },
    ])
    for (const { at } of await readTrash(files))
      expect(Math.abs(at - Date.now())).toBeLessThan(10_000)

    await files.rename(note.trashedTo, 'Álgebra/Clase 1.md')
    expect((await readTrash(files)).map((thing) => thing.from)).toEqual(['Física'])
  })
})

it('a note about it that cannot be read hides that thing and no other', async () => {
  const files = new VaultRepository(nodeFileSystem, root)
  await files.writeNote('Rota.md', 'x', null)
  const { trashedTo } = await files.trash('Rota.md')
  writeFileSync(join(root, `${trashedTo}.meta.json`), '{')
  expect((await readTrash(files)).map((thing) => thing.from)).toEqual(['Física'])
})
