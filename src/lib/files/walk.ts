import type { VaultAccess } from '@/lib/vault/vault-access'

export interface WalkedFile {
  readonly path: string
  readonly size: number
  readonly mtimeMs: number
}

export interface Walked {
  /** Every folder but the root, each one after the one it is in. */
  readonly dirs: string[]
  readonly files: WalkedFile[]
}

/**
 * All that is under `root`, or nothing if it is not there. A folder that cannot be read
 * stops the walk: whoever copies a notebook must not take half of it for the whole.
 */
export async function walkFiles(access: VaultAccess, root = ''): Promise<Walked> {
  const dirs: string[] = []
  const files: WalkedFile[] = []
  if (root !== '' && !(await access.stat(root))) return { dirs, files }
  let level = [root]
  while (level.length > 0) {
    const listed = await Promise.all(
      level.map(async (dir) => ({ dir, entries: await access.listDir(dir) })),
    )
    level = []
    for (const { dir, entries } of listed)
      for (const entry of entries) {
        const path = dir === '' ? entry.name : `${dir}/${entry.name}`
        if (entry.kind === 'dir') level.push(path)
        else files.push({ path, size: entry.size, mtimeMs: entry.mtimeMs })
      }
    dirs.push(...level)
  }
  return { dirs, files }
}
