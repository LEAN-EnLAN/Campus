import { useState } from 'react'

const drafts = new Map<string, string>()

/** What is being typed in a box, still there after a look at another step or another screen. */
export function useDraft(box: string) {
  const [draft, setDraft] = useState(() => drafts.get(box) ?? '')
  const keep = (text: string) => {
    if (text) drafts.set(box, text)
    else drafts.delete(box)
    setDraft(text)
  }
  return [draft, keep] as const
}
