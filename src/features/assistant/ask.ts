import { useEffect, useRef } from 'react'

/** A question asked somewhere else (Hoy), for the panel to answer. */
const ASK = 'campus-ask'

export const askAssistant = (question: string) =>
  window.dispatchEvent(new CustomEvent<string>(ASK, { detail: question }))

export function useAsked(onAsk: (question: string) => void) {
  const latest = useRef(onAsk)
  latest.current = onAsk
  useEffect(() => {
    const hear = (event: Event) => latest.current((event as CustomEvent<string>).detail)
    window.addEventListener(ASK, hear)
    return () => window.removeEventListener(ASK, hear)
  }, [])
}
