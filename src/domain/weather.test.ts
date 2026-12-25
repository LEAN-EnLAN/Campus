import { expect, it } from 'vitest'

import { readSky } from './weather'

const current = {
  temperature_2m: 28.4,
  weather_code: 2,
  cloud_cover: 51,
  precipitation: 0,
  wind_speed_10m: 10,
  wind_direction_10m: 270,
}

it('reads a dry afternoon, with a west wind pushing the clouds to the right', () => {
  const sky = readSky({ current })!
  expect(sky).toMatchObject({ cover: 0.51, rain: 0, storm: false, degrees: 28 })
  expect(sky.words).toBe('algo nublado')
  expect(sky.wind[0]).toBeCloseTo(10)
  expect(sky.wind[1]).toBeCloseTo(0)
})

it.each([
  [0, 'despejado', false],
  [3, 'nublado', false],
  [48, 'niebla', false],
  [53, 'llovizna', true],
  [63, 'lluvia', true],
  [82, 'chaparrones', true],
  [96, 'tormenta', true],
])('code %i is "%s"', (weather_code, words, wet) => {
  const sky = readSky({ current: { ...current, weather_code } })!
  expect(sky.words).toBe(words)
  expect(sky.rain > 0).toBe(wet)
})

it('takes nothing on trust: anything odd is no sky at all', () => {
  for (const raw of [
    null,
    'x',
    {},
    { current: {} },
    { current: { ...current, cloud_cover: '9' } },
  ])
    expect(readSky(raw)).toBeNull()
  expect(readSky({ current: { ...current, cloud_cover: 900 } })!.cover).toBe(1)
})
