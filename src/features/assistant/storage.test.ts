import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
  answerWith,
  ASSISTANT_STORAGE_KEY,
  forgetKeys,
  maskApiKey,
  readAssistantKeys,
  removeProviderKey,
  saveProviderKey,
  settingsOf,
} from './storage'

const KEY = 'sk-ant-api03-very-secret-value-1234'
const claude = { apiKey: KEY, model: 'claude-haiku-5-5', name: 'Claude Haiku 5.5', low: true }
const gpt = { apiKey: 'sk-otra-5678', model: 'gpt-6.1-terra', name: 'GPT-6.1 Terra', low: true }

function everyStoredValue(): string[] {
  return [window.localStorage, window.sessionStorage].flatMap((store) =>
    Object.keys(store).map((name) => `${name}=${store.getItem(name)}`),
  )
}

describe('the keys of the student', () => {
  beforeEach(() => {
    window.localStorage.clear()
    window.sessionStorage.clear()
  })

  it('the first one answers; another waits until it is told to', () => {
    saveProviderKey('anthropic', { ...claude, apiKey: `  ${KEY}  ` })
    saveProviderKey('openai', gpt)
    expect(readAssistantKeys()).toEqual({
      answers: 'anthropic',
      keys: { anthropic: claude, openai: gpt },
    })
    answerWith('openai')
    expect(settingsOf(readAssistantKeys())).toEqual({ provider: 'openai', ...gpt })
    // Nobody without a key can answer.
    answerWith('groq')
    expect(readAssistantKeys().answers).toBe('openai')
  })

  it('lives under its one name and nowhere else', () => {
    window.localStorage.setItem('campus.theme', 'dark')
    saveProviderKey('anthropic', claude)
    const holding = everyStoredValue().filter((entry) => entry.includes(KEY))
    expect(holding).toHaveLength(1)
    expect(holding[0]).toMatch(new RegExp(`^${ASSISTANT_STORAGE_KEY}=`))
  })

  it('a browser that cannot write does not lose the key it had', () => {
    window.localStorage.setItem(
      'campus.assistant.v1',
      JSON.stringify({ apiKey: KEY, model: 'claude-haiku-5-5' }),
    )
    const full = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError')
    })
    expect(saveProviderKey('openai', gpt)).toBe(false)
    full.mockRestore()
    expect(readAssistantKeys().keys.anthropic).toEqual(claude)
  })

  it('deleting the one that answers passes the word on, and the last one leaves nothing', () => {
    saveProviderKey('anthropic', claude)
    saveProviderKey('openai', gpt)
    removeProviderKey('anthropic')
    expect(readAssistantKeys().answers).toBe('openai')
    expect(everyStoredValue().join()).not.toContain(KEY)
    removeProviderKey('openai')
    expect(window.localStorage).toHaveLength(0)
  })

  it('keeps the key from when there was only Anthropic, once', () => {
    window.localStorage.setItem(
      'campus.assistant.v1',
      JSON.stringify({ apiKey: KEY, model: 'claude-haiku-5-5' }),
    )
    expect(settingsOf(readAssistantKeys())).toEqual({ provider: 'anthropic', ...claude })
    expect(Object.keys(window.localStorage)).toEqual([ASSISTANT_STORAGE_KEY])
  })

  it('a deleted key does not come back from the old entry', () => {
    saveProviderKey('anthropic', claude)
    window.localStorage.setItem('campus.assistant.v1', JSON.stringify({ apiKey: KEY }))
    removeProviderKey('anthropic')
    expect(readAssistantKeys()).toEqual({ answers: null, keys: {} })
    expect(everyStoredValue().join()).not.toContain(KEY)
  })

  it('all of them can be forgotten at once', () => {
    saveProviderKey('anthropic', claude)
    saveProviderKey('openai', gpt)
    forgetKeys()
    expect(window.localStorage).toHaveLength(0)
  })

  it('reads garbage as nothing', () => {
    for (const raw of [
      '{nope',
      '3',
      '{"keys":{"anthropic":{"apiKey":""},"otra":{"apiKey":"x"}}}',
    ]) {
      window.localStorage.setItem(ASSISTANT_STORAGE_KEY, raw)
      expect(readAssistantKeys()).toEqual({ answers: null, keys: {} })
    }
  })

  it('ignores an empty key, and masks to the last four characters', () => {
    saveProviderKey('openai', { ...gpt, apiKey: '   ' })
    expect(window.localStorage).toHaveLength(0)
    expect(maskApiKey(KEY)).toBe('…1234')
  })
})
