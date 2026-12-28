import { describe, expect, it } from 'vitest'

import {
  cloudUnreachableMessage,
  isCloudUnreachable,
  linkError,
  translateAuthError,
} from './auth-errors'

describe('translateAuthError', () => {
  it('says there is no connection when the device is offline', () => {
    expect(translateAuthError('Failed to fetch', false)).toBe(
      'No tenés conexión a internet. Revisala y probá de nuevo.',
    )
  })

  it('does not blame the connection when the device is online and the service is silent', () => {
    const text = translateAuthError('Failed to fetch', true)

    expect(text).toBe(
      'Campus Cloud no responde ahora. Tu conexión está bien: probá de nuevo en un rato.',
    )
    expect(text).not.toMatch(/Revisá tu conexión/)
  })

  it.each(['fetch failed', 'NetworkError when attempting to fetch resource.', 'Load failed'])(
    'treats "%s" as the service not answering',
    (message) => {
      expect(translateAuthError(message, true)).toMatch(/Campus Cloud no responde/)
    },
  )

  it.each(['502 Bad Gateway', 'Service Unavailable', 'upstream request timeout'])(
    'treats "%s" as the service not answering',
    (message) => {
      expect(translateAuthError(message, true)).toMatch(/Campus Cloud no responde/)
    },
  )

  it('keeps the specific messages for specific problems', () => {
    expect(translateAuthError('Invalid login credentials', true)).toBe(
      'Email o contraseña incorrectos.',
    )
    expect(translateAuthError('User already registered', true)).toBe(
      'Ya existe una cuenta con ese email.',
    )
  })

  it('tells what to do about an email without confirming, and a password again', () => {
    expect(translateAuthError('Email not confirmed', true)).toMatch(/no confirmaste tu email/)
    expect(
      translateAuthError('New password should be different from the old password.', true),
    ).toMatch(/distinta/)
    expect(translateAuthError('Auth session missing!', true)).toMatch(/enlace ya no sirve/)
  })

  it('never lets an English message through', () => {
    expect(translateAuthError('something exploded', true)).toBe(
      'No pudimos completar la operación. Probá de nuevo.',
    )
  })
})

describe('linkError', () => {
  it('finds the error an email link came back with, in the hash or the query', () => {
    expect(
      linkError({ hash: '#error=access_denied&error_code=otp_expired', search: '' }),
    ).toMatch(/ya no sirve/)
    expect(linkError({ hash: '', search: '?error_code=otp_expired' })).toMatch(/ya no sirve/)
    expect(linkError({ hash: '#access_token=t&type=recovery', search: '' })).toBeNull()
    expect(linkError({ hash: '', search: '?modo=entrar' })).toBeNull()
  })
})

describe('cloudUnreachableMessage', () => {
  it('tells offline from the service being down', () => {
    expect(cloudUnreachableMessage(false)).toMatch(/conexión a internet/)
    expect(cloudUnreachableMessage(true)).toMatch(/Campus Cloud no responde/)
  })
})

describe('isCloudUnreachable', () => {
  it('recognises both connection sentences and nothing else', () => {
    expect(isCloudUnreachable(cloudUnreachableMessage(false))).toBe(true)
    expect(isCloudUnreachable(cloudUnreachableMessage(true))).toBe(true)
    expect(isCloudUnreachable('Email o contraseña incorrectos.')).toBe(false)
    expect(isCloudUnreachable(null)).toBe(false)
  })
})
