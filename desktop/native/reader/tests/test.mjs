#!/usr/bin/env node
/** Compile and run Tests.swift: how a page becomes text, with no file and no model. */
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const tmp = mkdtempSync(join(tmpdir(), 'campus-reader-'))
try {
  const exe = join(tmp, 'tests')
  const sources = ['../Core.swift', 'Tests.swift'].map((f) => join(HERE, f))
  execFileSync(
    'xcrun',
    ['swiftc', '-swift-version', '5', '-parse-as-library', ...sources, '-o', exe],
    { stdio: 'inherit' },
  )
  execFileSync(exe, { stdio: 'inherit' })
} catch {
  process.exitCode = 1
} finally {
  rmSync(tmp, { recursive: true, force: true })
}
