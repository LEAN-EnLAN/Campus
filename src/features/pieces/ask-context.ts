import { createContext } from 'react'

/** How a piece asks the next question, where there is a conversation to go on with. */
export const AskContext = createContext<((question: string) => void) | null>(null)
