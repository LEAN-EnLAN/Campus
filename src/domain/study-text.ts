/** Lower case, no accents, SAME length as the input, so indexes are interchangeable. */
export function normalizeText(text: string): string {
  return Array.from(text.normalize('NFC'), (char) => {
    const plain = char.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
    return plain.length === char.length ? plain : char
  }).join('')
}

/** "1 guía", "2 guías": the unit is typed in plural, and one of them is not. */
export function unitFor(amount: number, unit: string): string {
  if (amount !== 1) return unit
  return unit
    .replace(/([cs])iones$/, '$1ión')
    .replace(/(res|ex)[úá](?=menes$)/, (_, start) => (start === 'res' ? 'resu' : 'exa'))
    .replace(/menes$/, 'men')
    .replace(/(al|ad|or)es$/, '$1')
    .replace(/([aeoáéíóú])s$/, '$1')
}
