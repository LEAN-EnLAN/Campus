import type { CSSProperties } from 'react'

import anthropic from '@/assets/providers/anthropic.svg'
import claude from '@/assets/providers/claude.svg'
import deepseek from '@/assets/providers/deepseek.svg'
import google from '@/assets/providers/google.svg'
import groq from '@/assets/providers/groq.svg'
import local from '@/assets/providers/local.svg'
import mistral from '@/assets/providers/mistral.svg'
import openai from '@/assets/providers/openai.svg'
import openrouter from '@/assets/providers/openrouter.svg'
import xai from '@/assets/providers/xai.svg'
import type { AgentName } from '@/lib/agent/client'
import type { ProviderId } from '@/lib/ai/providers'

const MARKS: Record<ProviderId | AgentName, string> = {
  anthropic,
  claude,
  codex: openai,
  deepseek,
  google,
  groq,
  local,
  mistral,
  openai,
  openrouter,
  xai,
}

/** Whose it is, in one ink. The name is always written beside it. */
export function ProviderMark({ of }: { of: ProviderId | AgentName }) {
  return (
    <span
      className="provider-mark"
      aria-hidden="true"
      style={{ '--mark-image': `url("${MARKS[of]}")` } as CSSProperties}
    />
  )
}
