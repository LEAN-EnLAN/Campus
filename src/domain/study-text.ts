/** Lower case, no accents, SAME length as the input, so indexes are interchangeable. */
export function normalizeText(text: string): string {
  return Array.from(text.normalize('NFC'), (char) => {
    const plain = char.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
    return plain.length === char.length ? plain : char
  }).join('')
}
