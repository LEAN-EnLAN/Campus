import { useEffect, useRef } from 'react'

import { Button } from '@/components/ui/button'
import type { AgentName } from '@/lib/agent/client'
import { PROVIDERS, type ProviderId } from '@/lib/ai/providers'

import { AGENT_LABEL, saveChoice } from './use-agents'

/** Where the student's notes go, said once before anybody of theirs reads any. */
export function Told({
  by,
  yes,
  onYes,
  onNo,
}: {
  by: { agent: AgentName } | { provider: ProviderId }
  yes: string
  onYes: () => void
  onNo: () => void
}) {
  const box = useRef<HTMLDivElement>(null)
  // It interrupts what they were writing: read it from here, and Tab to the answer.
  useEffect(() => box.current?.focus({ preventScroll: true }), [])
  return (
    <div
      ref={box}
      tabIndex={-1}
      className="ask-told"
      role="group"
      aria-label="Antes de la primera pregunta"
      aria-describedby="ask-told-text"
    >
      {'agent' in by ? (
        <p id="ask-told-text">
          {AGENT_LABEL[by.agent]} lee tus apuntes
          {by.agent === 'codex' ? ' y otros archivos de esta computadora' : ''}. Lo que lea va a{' '}
          {by.agent === 'claude' ? 'Anthropic' : 'OpenAI'}, con tu cuenta.
        </p>
      ) : (
        <p id="ask-told-text">
          Las partes de tus apuntes que sirvan para responder van a{' '}
          {PROVIDERS[by.provider].name}, con tu clave.
        </p>
      )}
      <Button
        variant="primary"
        onClick={() => {
          saveChoice('agent' in by ? { told: true } : { toldKey: by.provider })
          onYes()
        }}
      >
        {yes}
      </Button>
      <Button variant="ghost" onClick={onNo}>
        No
      </Button>
    </div>
  )
}
