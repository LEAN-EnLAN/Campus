#!/usr/bin/env node
/**
 * Compile and run Tests.swift: which voices, what is done to what they say, when each thing is seen and
 * how it is drawn. Then the helper itself, whole: a film of two seconds, and everything it has to refuse.
 */
import { execFileSync, spawnSync } from 'node:child_process'
import {
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const tmp = mkdtempSync(join(tmpdir(), 'campus-voice-'))

const check = (name, ok) => {
  console.log(`  ${ok ? 'PASS' : 'FAIL'} ${name}`)
  if (!ok) process.exitCode = 1
}

/** Two seconds of a note, and one of nothing. */
function recording() {
  const rate = 16000
  const wav = Buffer.alloc(44 + rate * 3 * 2)
  wav.write('RIFF', 0)
  wav.writeUInt32LE(wav.length - 8, 4)
  wav.write('WAVEfmt ', 8)
  wav.writeUInt32LE(16, 16)
  wav.writeUInt16LE(1, 20)
  wav.writeUInt16LE(1, 22)
  wav.writeUInt32LE(rate, 24)
  wav.writeUInt32LE(rate * 2, 28)
  wav.writeUInt16LE(2, 32)
  wav.writeUInt16LE(16, 34)
  wav.write('data', 36)
  wav.writeUInt32LE(wav.length - 44, 40)
  for (let i = 0; i < rate * 2; i++)
    wav.writeInt16LE(Math.round(6000 * Math.sin(i / 6)), 44 + i * 2)
  return wav
}

function helper() {
  const exe = join(tmp, 'campus-voice')
  execFileSync('sh', [join(HERE, '..', 'build.sh'), exe], { stdio: 'pipe' })
  const wav = join(tmp, 'nota.wav')
  const clip = join(tmp, 'nota.m4a')
  const out = join(tmp, 'film.mp4')
  writeFileSync(wav, recording())
  const run = (command, input) => {
    const text = typeof input === 'string' ? input : JSON.stringify(input)
    const { stdout, status } = spawnSync(exe, [command], { input: text, encoding: 'utf8' })
    const said = stdout
      .trim()
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line))
    return { said, status, last: said.at(-1) }
  }
  const refuses = (name, command, input, why) => {
    const { last, status } = run(command, input)
    check(name, status === 1 && last?.error === why)
  }

  const spoken = run('speak', { out: clip, lines: [{ who: 0, text: 'La', clip: wav }] })
  check(
    'junta lo que ya está dicho',
    spoken.status === 0 && spoken.last.marks[0] === 0 && spoken.last.seconds > 2,
  )

  const film = {
    audio: clip,
    out,
    studio: join(tmp, 'no está.jpg'),
    lines: [{ who: 0, text: 'La, durante dos segundos.', at: 0 }],
    scenes: [
      { kind: 'title', title: 'Una nota', at: 0 },
      {
        kind: 'image',
        title: 'Sin foto',
        image: join(tmp, 'tampoco.png'),
        photo: true,
        at: 1.2,
      },
    ],
  }
  const made = run('film', film)
  const bytes = existsSync(out) ? readFileSync(out) : Buffer.alloc(0)
  check(
    'una película entera, aunque falten las fotos',
    made.status === 0 && made.last.drawn === 1,
  )
  check(
    'con su imagen y su sonido',
    ['moov', 'avc1', 'mp4a'].every((part) => bytes.includes(part)),
  )
  check(
    'no deja nada más al lado',
    !readdirSync(tmp).some((name) => name.startsWith('film.mp4.')),
  )
  refuses('no escribe encima de otra', 'film', film, 'cannot_write')
  check('y la que estaba sigue igual', existsSync(out) && readFileSync(out).equals(bytes))

  const quick = run('film', {
    ...film,
    out: join(tmp, 'rápida.mp4'),
    scenes: [0, 1.003, 1.223, 2.5].map((at) => ({ kind: 'idea', title: 'Ya', at })),
  })
  check('dos escenas casi juntas no la cortan', quick.status === 0 && quick.last.drawn === 1)

  const other = { ...film, out: join(tmp, 'otra.mp4') }
  refuses('lo que no es JSON', 'film', '{"audio":', 'bad_request')
  refuses(
    'una escena que no existe',
    'film',
    { ...other, scenes: [{ kind: 'x', at: 0 }] },
    'bad_request',
  )
  refuses('sin escenas', 'film', { ...other, scenes: [] }, 'bad_request')
  refuses(
    'un sonido que no lo es',
    'film',
    { ...other, audio: fileURLToPath(import.meta.url) },
    'bad_request',
  )
  refuses(
    'una carpeta que no está',
    'film',
    { ...other, out: join(tmp, 'no/film.mp4') },
    'cannot_write',
  )
  refuses(
    'una frase dicha que se perdió',
    'speak',
    { out: clip, lines: [{ who: 0, text: 'a', clip: '/no.wav' }] },
    'voice_failed',
  )
  refuses('nada que decir', 'speak', { out: clip, lines: [] }, 'bad_request')
  refuses('una orden que no existe', 'otra', '', 'bad_request')
  check('de lo que no salió no queda nada', !existsSync(other.out))
}

try {
  const exe = join(tmp, 'tests')
  const sources = [
    '../Core.swift',
    '../FilmPlan.swift',
    '../Glass.swift',
    '../Easel.swift',
    'Tests.swift',
  ].map((f) => join(HERE, f))
  execFileSync(
    'xcrun',
    ['swiftc', '-swift-version', '5', '-parse-as-library', ...sources, '-o', exe],
    { stdio: 'inherit' },
  )
  execFileSync(exe, { stdio: 'inherit' })
  helper()
} catch (error) {
  if (error.stderr) console.error(String(error.stderr))
  process.exitCode = 1
} finally {
  rmSync(tmp, { recursive: true, force: true })
}
