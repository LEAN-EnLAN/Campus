import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'

const answer = {
  current: { temperature_2m: 20.6, weather_code: 61, cloud_cover: 100, precipitation: 1.5 },
}
const send = vi.fn()

beforeEach(() => {
  vi.resetModules()
  localStorage.clear()
  send.mockReset().mockResolvedValue({ ok: true, json: () => Promise.resolve(answer) })
  vi.stubGlobal('fetch', send)
})
const load = () => import('./weather')

it('asks once for the city and sends nothing about the student', async () => {
  const { useFreshWeather } = await load()
  const { result, rerender } = renderHook(() => useFreshWeather(true))
  await waitFor(() => expect(result.current?.words).toBe('lluvia'))
  rerender()
  expect(send).toHaveBeenCalledTimes(1)
  const [url, options] = send.mock.calls[0]!
  expect(url).toMatch(/^https:\/\/api\.open-meteo\.com\/.*latitude=-32\.95&longitude=-60\.64&/)
  expect(options).toMatchObject({ credentials: 'omit', referrerPolicy: 'no-referrer' })
})

it('asks nobody when it is off, and forgets what it had', async () => {
  const { setWeatherOn, useFreshWeather } = await load()
  const { result } = renderHook(() => useFreshWeather(true))
  await waitFor(() => expect(result.current).not.toBeNull())
  act(() => setWeatherOn(false))
  expect(result.current).toBeNull()
  expect(localStorage.getItem('campus.weather')).toBeNull()

  vi.resetModules()
  const again = await load()
  renderHook(() => again.useFreshWeather(true))
  expect(send).toHaveBeenCalledTimes(1)
})

it('has no weather offline, and does not insist', async () => {
  send.mockRejectedValue(new TypeError('offline'))
  const { useFreshWeather } = await load()
  const { result, unmount } = renderHook(() => useFreshWeather(true))
  await act(async () => {})
  unmount()
  renderHook(() => useFreshWeather(true))
  expect(result.current).toBeNull()
  expect(send).toHaveBeenCalledTimes(1)
})

it('does not show yesterday’s sky', async () => {
  send.mockRejectedValue(new TypeError('offline'))
  localStorage.setItem(
    'campus.weather',
    JSON.stringify({ at: Date.now() - 3 * 60 * 60_000, raw: answer }),
  )
  const { useWeather } = await load()
  expect(renderHook(() => useWeather()).result.current.sky).toBeNull()
})
