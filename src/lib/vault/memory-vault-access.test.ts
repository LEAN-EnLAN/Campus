import { expect, it } from 'vitest'

import { memoryVaultAccess } from './memory-vault-access'

/** The demo's folder keeps the rules of a real one. */

it("shows the student's files and not Campus's own", async () => {
  const vault = memoryVaultAccess()
  await vault.writeNote('.campus/settings.json', '{}', null)
  await vault.writeNote('Redes/a.md', 'A', null)
  expect((await vault.listDir('')).map((e) => e.name)).toEqual(['Redes'])
  expect((await vault.listDir('.campus')).map((e) => e.name)).toEqual(['settings.json'])
})

it('writes only notes, and says the mtime the next write presents', async () => {
  const vault = memoryVaultAccess()
  await expect(vault.writeNote('a.pdf', 'x', null)).rejects.toMatchObject({ code: 'not_text' })
  const written = await vault.writeNote('a.md', 'uno', null)
  await vault.writeNote('a.md', 'dos', written!.mtimeMs)
  expect((await vault.readNote('a.md')).contents).toBe('dos')
})
