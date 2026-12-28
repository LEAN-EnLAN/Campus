import type { Idea, Verdict } from '@/domain/lesson'
import { sayMath } from '@/domain/say-math'
import { Inline } from '@/features/assistant/rich-text'

const KNOWN: Record<Verdict, string> = {
  bien: 'ya la sabés',
  casi: 'te costó',
  mal: 'todavía no',
}
export const howKnown = (idea: Idea) => (idea.verdict ? KNOWN[idea.verdict] : 'sin ver')

/** The ideas of a topic in their order, with how well each is known. One is a lesson away. */
export function IdeaMap({
  topic,
  ideas,
  onPick,
}: {
  topic: string
  ideas: readonly Idea[]
  onPick: (name: string) => void
}) {
  return (
    <ol className="idea-map" aria-label={`Ideas de ${topic}`}>
      {ideas.map((idea) => (
        <li key={idea.name} data-verdict={idea.verdict ?? undefined}>
          <button
            type="button"
            aria-label={`${sayMath(idea.name)}, ${howKnown(idea)}`}
            onClick={() => onPick(idea.name)}
          >
            <Inline text={idea.name} />
          </button>
        </li>
      ))}
    </ol>
  )
}
