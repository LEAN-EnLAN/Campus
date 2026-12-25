import { useEffect, useRef } from 'react'

/**
 * The voice while it is heard, where the microphone was: two strands in the
 * button's own ink that swell with it. Under reduced motion it holds still and
 * only its height follows the voice.
 *
 * The idea is Siri Wave (21st.dev, by 40973894); the drawing is ours.
 */
export function VoiceWave({ level }: { level: { readonly current: number } }) {
  const ref = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = ref.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const dpr = window.devicePixelRatio || 1
    const { clientWidth: width, clientHeight: height } = canvas
    canvas.width = width * dpr
    canvas.height = height * dpr
    ctx.scale(dpr, dpr)
    ctx.strokeStyle = getComputedStyle(canvas).color
    ctx.lineCap = 'round'
    let heard = 0
    let frame = requestAnimationFrame(function draw(now) {
      // Speech is quiet on the meter: lift it, rise fast and fall slowly.
      const target = Math.min(1, Math.max(0, level.current) * 2.5) ** 0.7
      heard += (target - heard) * (target > heard ? 0.35 : 0.08)
      const time = still ? 0.6 : now / 1000
      ctx.clearRect(0, 0, width, height)
      for (const [size, speed, turns, alpha] of STRANDS) {
        ctx.globalAlpha = alpha
        ctx.lineWidth = 1.75
        ctx.beginPath()
        for (let x = 1; x < width; x += 1) {
          const at = (x / width) * 2 - 1
          const swell = (1 - at * at) ** 1.5 * (0.14 + 0.86 * heard) * size
          const y = height / 2 + Math.sin(at * turns - time * speed) * swell * (height / 2 - 1)
          ctx.lineTo(x, y)
        }
        ctx.stroke()
      }
      frame = requestAnimationFrame(draw)
    })
    return () => cancelAnimationFrame(frame)
  }, [level])

  return <canvas ref={ref} aria-hidden="true" className="voice-wave" />
}

/** Height, speed, turns, opacity. */
const STRANDS = [
  [0.62, -4.2, 5.2, 0.45],
  [1, 6, 4.2, 1],
] as const
