import { act, render } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

const auth = vi.hoisted(() => ({
  getSession: vi.fn(async () => ({ data: { session: null } })),
  onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
  signUp: vi.fn(),
  signInWithPassword: vi.fn(),
  signOut: vi.fn(),
}))
vi.mock('@/lib/supabase', () => ({ supabase: { auth } }))

import { AuthProvider, useAuth } from './auth-context'

function capture() {
  let value!: ReturnType<typeof useAuth>
  function Probe() {
    value = useAuth()
    return null
  }
  render(
    <AuthProvider>
      <Probe />
    </AuthProvider>,
  )
  return () => value
}

describe('signUp on a hosted project', () => {
  it('sends the confirmation link back to THIS origin, at /login', async () => {
    auth.signUp.mockResolvedValue({ data: { session: { access_token: 't' } }, error: null })
    const get = capture()

    await act(async () => {
      await get().signUp('a@b.com', 'secret1', 'Cami')
    })

    expect(auth.signUp).toHaveBeenCalledWith({
      email: 'a@b.com',
      password: 'secret1',
      options: {
        data: { display_name: 'Cami' },
        emailRedirectTo: `${window.location.origin}/login`,
      },
    })
  })

  it('carries the signup consent in the metadata the profile trigger reads', async () => {
    auth.signUp.mockResolvedValue({ data: { session: null }, error: null })
    const get = capture()

    await act(async () => {
      await get().signUp('a@b.com', 'secret1', 'Cami', { metricsConsent: true })
    })

    expect(auth.signUp).toHaveBeenLastCalledWith(
      expect.objectContaining({
        options: expect.objectContaining({
          data: { display_name: 'Cami', metrics_consent: true },
        }),
      }),
    )
  })

  it('reports that e-mail confirmation is pending when no session comes back', async () => {
    auth.signUp.mockResolvedValue({ data: { session: null }, error: null })
    const get = capture()

    let result!: Awaited<ReturnType<ReturnType<typeof useAuth>['signUp']>>
    await act(async () => {
      result = await get().signUp('a@b.com', 'secret1', 'Cami')
    })

    expect(result).toEqual({ error: null, needsConfirmation: true })
  })

  it('does not ask for confirmation when the session is already there', async () => {
    auth.signUp.mockResolvedValue({ data: { session: { access_token: 't' } }, error: null })
    const get = capture()

    let result!: Awaited<ReturnType<ReturnType<typeof useAuth>['signUp']>>
    await act(async () => {
      result = await get().signUp('a@b.com', 'secret1', 'Cami')
    })

    expect(result).toEqual({ error: null, needsConfirmation: false })
  })

  it.each([
    [
      'For security purposes, you can only request this after 42 seconds.',
      /Demasiados intentos/,
    ],
    ['Signups not allowed for this instance', /registro.*deshabilitado/i],
  ])('translates the hosted-only error %j', async (message, expected) => {
    auth.signUp.mockResolvedValue({ data: { session: null }, error: { message } })
    const get = capture()

    let result!: Awaited<ReturnType<ReturnType<typeof useAuth>['signUp']>>
    await act(async () => {
      result = await get().signUp('a@b.com', 'secret1', 'Cami')
    })

    expect(result.error).toMatch(expected)
    expect(result.needsConfirmation).toBe(false)
  })
})

describe('the session', () => {
  it('is nobody’s when the check fails, instead of loading for ever', async () => {
    auth.getSession.mockRejectedValueOnce(new Error('lock timeout'))
    const get = capture()
    await act(async () => {})
    expect(get().loading).toBe(false)
    expect(get().session).toBeNull()
  })

  it('says it when signing out did not work, and only then', async () => {
    let tell: (event: string, session: object | null) => void = () => {}
    auth.onAuthStateChange.mockImplementationOnce(((listener: typeof tell) => {
      tell = listener
      return { data: { subscription: { unsubscribe: vi.fn() } } }
    }) as never)
    const get = capture()
    await act(async () => {})
    await act(async () => tell('SIGNED_IN', { user: { id: 'u' } }))

    // Offline with an expired token: Supabase answers with an error and keeps the session.
    auth.signOut.mockResolvedValueOnce({ error: new Error('Failed to fetch') })
    await expect(get().signOut()).rejects.toThrow('Failed to fetch')

    // The server failed, but this device did forget the session.
    auth.signOut.mockImplementationOnce(async () => {
      tell('SIGNED_OUT', null)
      return { error: new Error('503') }
    })
    await act(async () => expect(await get().signOut()).toBeUndefined())
    expect(get().session).toBeNull()
  })
})
