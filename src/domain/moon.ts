/** How much of the moon is lit tonight. Good to a few hours, plenty for a picture. Pure. */
const DAY_MS = 86_400_000
const SYNODIC = 29.530588853
/** A new moon: 6 January 2000, 18:14 UTC. */
const NEW_MOON = Date.UTC(2000, 0, 6, 18, 14)

/** 0 new, 0.25 first quarter, 0.5 full, 0.75 last quarter. */
export function moonPhase(date: Date): number {
  const age = (date.getTime() - NEW_MOON) / DAY_MS / SYNODIC
  return age - Math.floor(age)
}
