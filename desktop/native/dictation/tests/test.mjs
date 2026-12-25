#!/usr/bin/env node
/** Compile and run Tests.swift against a stand-in for Groq on loopback. */
import { execFileSync, spawn } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const tmp = mkdtempSync(join(tmpdir(), 'campus-dictation-'))
const problems = []

const server = createServer((req, res) => {
  const chunks = []
  req.on('data', (c) => chunks.push(c))
  req.on('end', () => {
    const body = Buffer.concat(chunks).toString('latin1')
    if (req.url === '/stolen') problems.push('followed a redirect')
    if (req.headers.authorization !== 'Bearer gsk_prueba') problems.push('authorization')
    for (const part of [
      'name="model"\r\n\r\nwhisper-large-v3-turbo\r\n',
      'name="language"\r\n\r\nes\r\n',
      'name="response_format"\r\n\r\njson\r\n',
      'filename="dictado.wav"\r\nContent-Type: audio/wav\r\n\r\nRIFF',
    ])
      if (!body.includes(part)) problems.push(`multipart: ${JSON.stringify(part)}`)
    const status = Number(req.url.slice(1)) || 200
    if (req.url === '/redirect') return res.writeHead(307, { location: '/stolen' }).end()
    res.writeHead(status, { 'content-type': 'application/json' })
    res.end(
      req.url === '/broken'
        ? '<html>'
        : JSON.stringify(status === 200 ? { text: ' hola ñandú ' } : { error: {} }),
    )
  })
})

server.listen(0, '127.0.0.1', () => {
  const exe = join(tmp, 'tests')
  const sources = ['../Core.swift', '../Keychain.swift', 'Tests.swift'].map((f) =>
    join(HERE, f),
  )
  execFileSync(
    'xcrun',
    ['swiftc', '-swift-version', '5', '-parse-as-library', ...sources, '-o', exe],
    { stdio: 'inherit' },
  )
  spawn(exe, [`http://127.0.0.1:${server.address().port}`], { stdio: 'inherit' }).on(
    'exit',
    (code) => {
      server.close()
      rmSync(tmp, { recursive: true, force: true })
      for (const p of problems) console.log(`  FAIL ${p}`)
      process.exitCode = code || problems.length ? 1 : 0
    },
  )
})
