import { beforeEach, describe, expect, it, vi } from 'vitest'

import { memoryVaultAccess } from '@/lib/vault/memory-vault-access'

import { mirrorNotes } from './notes-mirror'

type Memory = ReturnType<typeof memoryVaultAccess>
let account: Memory
let folder: Memory

const png = () => new Blob([new Uint8Array([1, 2, 3])], { type: 'image/png' })
const notesIn = (vault: Memory) =>
  Object.fromEntries([...vault.files()].filter(([path]) => path.startsWith('Notas/')))
const trashIn = (vault: Memory) =>
  [...vault.files()].filter(([path]) => path.startsWith('.campus/trash/')).map(([, t]) => t)
async function edit(vault: Memory, path: string, contents: string) {
  const { mtimeMs } = await vault.readNote(path)
  await vault.writeNote(path, contents, mtimeMs)
}

beforeEach(async () => {
  account = memoryVaultAccess()
  folder = memoryVaultAccess()
  await account.writeNote('Álgebra/Clase 1.md', 'uno', null)
  await account.writeNote('Suelta.md', 'dos', null)
  await account.addFile('Álgebra/curva.png', png())
  await account.mkdir('Vacía')
})

describe('the account’s notebook in the copy on this computer', () => {
  it('arrives whole, and a second copy with nothing new reads and writes nothing', async () => {
    expect(await mirrorNotes(account, folder)).toBe(3)
    expect(notesIn(folder)).toMatchObject({
      'Notas/Álgebra/Clase 1.md': 'uno',
      'Notas/Suelta.md': 'dos',
    })
    expect((await folder.readFile('Notas/Álgebra/curva.png')).size).toBe(3)
    expect(await folder.stat('Notas/Vacía')).toMatchObject({ kind: 'dir' })

    const read = vi.spyOn(account, 'readFile')
    const write = vi.spyOn(folder, 'writeNote')
    expect(await mirrorNotes(account, folder)).toBe(0)
    expect(read).not.toHaveBeenCalled()
    expect(write).not.toHaveBeenCalled()
  })

  it('follows a change without filling the trash with old versions', async () => {
    await mirrorNotes(account, folder)
    await edit(account, 'Suelta.md', 'dos y medio')
    expect(await mirrorNotes(account, folder)).toBe(1)
    expect(notesIn(folder)['Notas/Suelta.md']).toBe('dos y medio')
    expect(trashIn(folder)).toEqual([])
  })

  it('never writes over what somebody wrote in the folder: that goes to its trash', async () => {
    await mirrorNotes(account, folder)
    await edit(folder, 'Notas/Suelta.md', 'escrito acá')
    await mirrorNotes(account, folder)
    expect(notesIn(folder)['Notas/Suelta.md']).toBe('dos')
    expect(trashIn(folder)).toContain('escrito acá')
  })

  it('a rename and a delete leave nothing behind, and what is not ours stays', async () => {
    await mirrorNotes(account, folder)
    await folder.writeNote('Notas/Mía.md', 'no vino de la cuenta', null)
    await account.rename('Álgebra', 'Análisis')
    await account.trash('Suelta.md')
    await mirrorNotes(account, folder)
    expect(Object.keys(notesIn(folder)).sort()).toEqual([
      'Notas/Análisis/Clase 1.md',
      'Notas/Análisis/curva.png',
      'Notas/Mía.md',
    ])
    expect(await folder.stat('Notas/Álgebra')).toBeNull()
  })

  it('one that cannot be copied does not stop the others, and it says so', async () => {
    const readFile = account.readFile
    account.readFile = (path) =>
      path === 'Suelta.md' ? Promise.reject(new Error('sin red')) : readFile(path)
    await expect(mirrorNotes(account, folder)).rejects.toThrow('sin red')
    expect(notesIn(folder)).toHaveProperty(['Notas/Álgebra/Clase 1.md'], 'uno')
    account.readFile = readFile
    expect(await mirrorNotes(account, folder)).toBe(1)
    expect(notesIn(folder)['Notas/Suelta.md']).toBe('dos')
  })
})
