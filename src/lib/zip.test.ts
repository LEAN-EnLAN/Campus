import { crc32 as zlibCrc32 } from 'node:zlib'

import { expect, it } from 'vitest'

import { crc32, zip } from './zip'

const bytesOf = async (blob: Blob) => new DataView(await blob.arrayBuffer())
const text = (view: DataView, at: number, size: number) =>
  new TextDecoder().decode(new Uint8Array(view.buffer, at, size))

it('sums like everybody else', () => {
  for (const some of ['', 'a', 'Ñandú 🪶'.repeat(50)]) {
    const bytes = new TextEncoder().encode(some)
    expect(crc32(bytes)).toBe(zlibCrc32(bytes))
  }
})

it('keeps every file where the index says it is', async () => {
  const files = [
    ['campus-datos.json', '{}'],
    ['Notas/Álgebra/Clase 1.md', '# Ñandú\n'],
    ['Notas/vacía.md', ''],
  ] as const
  const view = await bytesOf(
    await zip(
      files.map(([path, contents]) => ({
        path,
        contents,
        modified: new Date(2026, 11, 27, 13, 5, 8),
      })),
    ),
  )
  const end = view.byteLength - 22
  expect(view.getUint32(end, true)).toBe(0x06054b50)
  expect(view.getUint16(end + 10, true)).toBe(files.length)
  let at = view.getUint32(end + 16, true)
  for (const [path, contents] of files) {
    expect(view.getUint32(at, true)).toBe(0x02014b50)
    const name = view.getUint16(at + 28, true)
    expect(text(view, at + 46, name)).toBe(path)
    // 27/12/2026 13:05:08, as DOS says it.
    expect(view.getUint16(at + 12, true)).toBe((13 << 11) | (5 << 5) | 4)
    expect(view.getUint16(at + 14, true)).toBe((46 << 9) | (12 << 5) | 27)
    const local = view.getUint32(at + 42, true)
    expect(view.getUint32(local, true)).toBe(0x04034b50)
    expect(text(view, local + 30 + name, view.getUint32(at + 24, true))).toBe(contents)
    at += 46 + name
  }
  expect(at).toBe(end)
})
