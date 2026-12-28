/**
 * The folder's session changes id when the server restarts, but the app keeps the one
 * it started with. This is where the first one leads now.
 */
const now = new Map<string, string>()

export function vaultRenewed(first: string, current: string): void {
  now.set(first, current)
}

export function currentVaultId(first: string): string {
  return now.get(first) ?? first
}
