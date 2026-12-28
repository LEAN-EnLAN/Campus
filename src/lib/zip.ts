/**
 * A ZIP that only keeps files together: nothing is compressed, so it is written in one
 * pass and opens anywhere. Names are UTF-8.
 */

export interface ZipEntry {
  readonly path: string
  readonly contents: string | Blob
  readonly modified: Date
}

const CRC = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1
  return c >>> 0
})

export function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff
  for (const byte of bytes) c = (c >>> 8) ^ CRC[(c ^ byte) & 0xff]!
  return (c ^ 0xffffffff) >>> 0
}

/** The two halves of a DOS moment, in the computer's own hour. It starts in 1980. */
function dosTime(d: Date): [time: number, date: number] {
  const year = Math.max(d.getFullYear(), 1980)
  return [
    (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1),
    ((year - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate(),
  ]
}

/** Little-endian, each number with the bytes it takes. */
function record(...fields: [value: number, bytes: 2 | 4][]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(fields.reduce((sum, [, bytes]) => sum + bytes, 0))
  const view = new DataView(out.buffer)
  let at = 0
  for (const [value, bytes] of fields) {
    if (bytes === 2) view.setUint16(at, value, true)
    else view.setUint32(at, value, true)
    at += bytes
  }
  return out
}

const UTF8_NAMES = 0x0800
const VERSION = 20

export async function zip(entries: Iterable<ZipEntry>): Promise<Blob> {
  const parts: BlobPart[] = []
  const index: BlobPart[] = []
  let offset = 0
  let indexSize = 0
  let count = 0
  for (const { path, contents, modified } of entries) {
    const name = new TextEncoder().encode(path)
    const body = new Blob([contents])
    const sum = crc32(new Uint8Array(await body.arrayBuffer()))
    const [time, date] = dosTime(modified)
    const common: [number, 2 | 4][] = [
      [VERSION, 2],
      [UTF8_NAMES, 2],
      [0, 2],
      [time, 2],
      [date, 2],
      [sum, 4],
      [body.size, 4],
      [body.size, 4],
      [name.length, 2],
      [0, 2],
    ]
    const head = record([0x04034b50, 4], ...common)
    parts.push(head, name, body)
    const line = record(
      [0x02014b50, 4],
      [VERSION, 2],
      ...common,
      [0, 2],
      [0, 2],
      [0, 2],
      [0, 4],
      [offset, 4],
    )
    index.push(line, name)
    offset += head.length + name.length + body.size
    indexSize += line.length + name.length
    count += 1
  }
  const end = record(
    [0x06054b50, 4],
    [0, 2],
    [0, 2],
    [count, 2],
    [count, 2],
    [indexSize, 4],
    [offset, 4],
    [0, 2],
  )
  return new Blob([...parts, ...index, end], { type: 'application/zip' })
}
