#!/usr/bin/env node
/**
 * Builds desktop/src-tauri/icons/icon.icns from docs/brand/favicon-1024.png (macOS only).
 *
 * macOS draws app icons on a 1024 grid where the shape takes 824 and the rest is
 * air; the favicon fills its square, so in the Dock it would look bigger than
 * every other app. This scales it to 824 and pads it back to 1024.
 */
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const source = join(REPO, 'docs/brand/favicon-1024.png')
const out = join(REPO, 'desktop/src-tauri/icons/icon.icns')
const work = mkdtempSync(join(tmpdir(), 'campus-icon-'))
const sips = (...args) => execFileSync('/usr/bin/sips', args, { stdio: 'ignore' })

try {
  const base = join(work, 'base.png')
  sips('-z', '824', '824', source, '--out', base)
  sips('-p', '1024', '1024', base)
  const set = join(work, 'icon.iconset')
  mkdirSync(set)
  for (const size of [16, 32, 128, 256, 512]) {
    sips('-z', `${size}`, `${size}`, base, '--out', join(set, `icon_${size}x${size}.png`))
    sips(
      '-z',
      `${size * 2}`,
      `${size * 2}`,
      base,
      '--out',
      join(set, `icon_${size}x${size}@2x.png`),
    )
  }
  execFileSync('/usr/bin/iconutil', ['-c', 'icns', set, '-o', out])
  console.log(`[icon] ${out}`)
} finally {
  rmSync(work, { recursive: true, force: true })
}
