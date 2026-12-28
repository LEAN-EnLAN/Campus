import { VaultError } from '@/lib/vault/errors'

/**
 * The capability of the server that is running NOW.
 *
 * It is written into the page when the page is served, so a server that restarts
 * leaves an open page with the old one and every save refused. The page asks for
 * itself again and reads the new one: the same thing a reload would do, without
 * losing what is on the screen. Only this origin can read the answer.
 */
const IN_PAGE = /__CAMPUS_VAULT_TOKEN__\s*=\s*("(?:[^"\\]|\\.)*")/

export const vaultToken = () => window.__CAMPUS_VAULT_TOKEN__ ?? ''

let renewing: Promise<string> | null = null

export function renewVaultToken(): Promise<string> {
  renewing ??= (async () => {
    let page: string
    try {
      const response = await fetch('/', { cache: 'no-store', headers: { accept: 'text/html' } })
      page = await response.text()
    } catch {
      throw new VaultError('unavailable')
    }
    const found = IN_PAGE.exec(page)?.[1]
    if (!found) throw new VaultError('unauthorized')
    // The agent, the sources and the voice read it from here too.
    return (window.__CAMPUS_VAULT_TOKEN__ = JSON.parse(found) as string)
  })().finally(() => {
    renewing = null
  })
  return renewing
}

/** Ask with the token at hand, and once more with a new one if that server is gone. */
export async function withVaultToken<T>(ask: (token: string) => Promise<T>): Promise<T> {
  try {
    return await ask(vaultToken())
  } catch (error) {
    if (!(error instanceof VaultError) || error.code !== 'unauthorized') throw error
    return ask(await renewVaultToken())
  }
}
