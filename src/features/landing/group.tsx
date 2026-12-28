import { useState, type CSSProperties } from 'react'

import { dealSheets, sheetsFor } from './share-out'

/** The visitor and four more. What they say is what everyone has read in some group. */
export const MEMBERS = [
  { name: 'Vos', excuse: '' },
  { name: 'Juli', excuse: 'Uh, recién veo esto' },
  { name: 'Fran', excuse: 'Arranco el finde, posta' },
  { name: 'Nico', excuse: 'Me bajo de la materia' },
  { name: 'Cami', excuse: '¿Era para hoy?' },
] as const

/**
 * The work, as the sheets it takes, in a pile for each of the group. Whoever is tapped
 * stops working, says so, and their sheets fly to the piles of the others. The ones for
 * today stick out of the visitor's.
 */
export function Group({
  total,
  today,
  working,
  onChange,
}: {
  total: number
  /** How much of it the visitor has for today. */
  today: number
  /** Positions in MEMBERS, the visitor (0) always among them. */
  working: readonly number[]
  onChange: (working: readonly number[]) => void
}) {
  const sheets = sheetsFor(total)
  const dealt = dealSheets(sheets, MEMBERS.length, working)
  const yours = dealt.filter((sheet) => sheet.owner === 0).length
  /** From this height up, they are today's. */
  const later = yours - Math.max(1, Math.round((today * sheets) / total))
  /** The sheets that changed hands with the last tap leave one after the other. */
  const [turns, setTurns] = useState<readonly number[]>([])

  function tap(member: number) {
    const next = working.includes(member)
      ? working.filter((m) => m !== member)
      : [...working, member].sort((a, b) => a - b)
    const after = dealSheets(sheets, MEMBERS.length, next)
    // From the top of the pile down, the way anyone would take them.
    const moving = after
      .map((_, i) => i)
      .filter((i) => after[i]!.owner !== dealt[i]!.owner)
      .sort((a, b) => dealt[b]!.height - dealt[a]!.height)
    setTurns(after.map((_, i) => Math.max(0, moving.indexOf(i))))
    onChange(next)
  }

  return (
    <div
      role="group"
      aria-label="Tu grupo"
      className="lp-group"
      style={{ '--sheets': sheets } as CSSProperties}
    >
      <div className="lp-piles" aria-hidden="true">
        {dealt.map(({ owner, height }, i) => (
          <i
            key={i}
            data-yours={owner === 0 || undefined}
            data-today={(owner === 0 && height >= later) || undefined}
            style={
              {
                // The visitor's pile is the last one, where there is room to grow.
                '--at': (owner + MEMBERS.length - 1) % MEMBERS.length,
                '--up': height,
                '--turn': turns[i] ?? 0,
                '--skew': `${((i * 37) % 9) - 4}deg`,
              } as CSSProperties
            }
          />
        ))}
      </div>
      {MEMBERS.map(({ name, excuse }, member) =>
        member === 0 ? (
          <p key={name} className="lp-member">
            <span className="lp-name">{name}</span>
          </p>
        ) : (
          <button
            key={name}
            type="button"
            className="lp-member"
            aria-pressed={working.includes(member)}
            aria-label={`${name} labura`}
            onClick={() => tap(member)}
          >
            <span className="lp-excuse">{excuse}</span>
            <span className="lp-name">{name}</span>
          </button>
        ),
      )}
    </div>
  )
}
