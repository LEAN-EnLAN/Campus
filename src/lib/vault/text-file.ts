/**
 * What Campus may open as a note, and so what it may ever write over.
 *
 * Two independent questions, because either alone let a PDF be destroyed: does the
 * NAME say it is text, and are the BYTES text. Nothing here guesses an encoding: a
 * lossy read that is saved back is the loss itself.
 *
 * Kept equal to `desktop/crates/campus-core/src/text.rs`; the contract test compares them.
 */
const TEXT_EXTENSIONS = new Set(
  (
    'md markdown mdown mkd txt text tex bib org rst adoc csv tsv json jsonl yaml yml toml ini ' +
    'log srt vtt ics html css js mjs ts jsx tsx py c h cc cpp hpp cs java kt go rs swift sql sh ' +
    'r m pas hs pl pro lua php rb asm s v vhd'
  ).split(' '),
)

/** `Unidad 3.PDF` → `pdf`. `Clase 1.5`, `.notas` and `Resumen` have none. */
export function extensionOf(path: string): string | null {
  const name = path.slice(Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\')) + 1)
  const found = /^.+\.([a-z0-9]{1,10})$/i.exec(name)?.[1]
  return found && /[a-z]/i.test(found) ? found.toLowerCase() : null
}

/** Does the name allow it to be a note? A name with no extension does. */
export function isTextName(path: string): boolean {
  const extension = extensionOf(path)
  return extension === null || TEXT_EXTENSIONS.has(extension)
}

const utf8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })

/** The exact text of these bytes (its BOM included), or null if they are not UTF-8 text. */
export function decodeText(bytes: Uint8Array): string | null {
  if (bytes.includes(0)) return null
  try {
    return utf8.decode(bytes)
  } catch {
    return null
  }
}
