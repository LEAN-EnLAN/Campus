import { useEffect } from 'react'

export const LANDING_TITLE = 'Campus — son cinco, laburan tres. ¿Cuánto te toca hoy?'
export const LANDING_DESCRIPTION =
  'Tu parte del proyecto final, repartida día por día, con los días libres que quieras. Y tu carrera, correlativas, finales y fechas. Gratis, de estudiantes para estudiantes.'

/** Title and description for as long as the landing is on screen. */
export function useLandingMeta(): void {
  useEffect(() => {
    const previousTitle = document.title
    document.title = LANDING_TITLE

    let meta = document.querySelector<HTMLMetaElement>('meta[name="description"]')
    const created = !meta
    if (!meta) {
      meta = document.createElement('meta')
      meta.name = 'description'
      document.head.append(meta)
    }
    const previousDescription = meta.content
    meta.content = LANDING_DESCRIPTION

    return () => {
      document.title = previousTitle
      if (created) meta.remove()
      else meta.content = previousDescription
    }
  }, [])
}
