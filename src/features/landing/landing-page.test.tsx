import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { exampleDate } from '@/domain/study-intake'
import { studyDayOf } from '@/domain/study-plan'
import { bringPlan, broughtPlan } from '@/lib/demo/brought-plan'

import { LANDING_PLANS } from './catalog-plans'
import { landingLinks } from './landing-links'
import { LandingPage } from './landing-page'
import { finalsLeft, HUNG } from './try-plan'

/** Standing still, the page is at once what it ends up being. */
beforeEach(() => {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('reduce'),
    addEventListener: () => {},
    removeEventListener: () => {},
  }))
  return () => vi.unstubAllGlobals()
})

describe('LandingPage', () => {
  it('has one h1, the landmarks, and both ways in', () => {
    render(<LandingPage />)
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    for (const landmark of ['banner', 'main', 'contentinfo'])
      expect(screen.getByRole(landmark)).toBeInTheDocument()
    for (const link of screen.getAllByRole('link', { name: 'Probar la demo' }))
      expect(link).toHaveAttribute('href', landingLinks.demo)
    expect(screen.getByRole('link', { name: 'Crear cuenta gratis' })).toHaveAttribute(
      'href',
      landingLinks.signUp,
    )
  })

  it('takes every link of the bar to a section that exists', () => {
    render(<LandingPage />)
    const bar = screen.getByRole('navigation', { name: 'Secciones' })
    const links = within(bar).getAllByRole('link')
    expect(links).toHaveLength(4)
    for (const link of links)
      expect(document.getElementById(link.getAttribute('href')!.slice(1))).not.toBeNull()
  })

  describe('the group', () => {
    const tap = (name: string) => fireEvent.click(screen.getByLabelText(`${name} labura`))
    const title = () => document.querySelector('h1')!.textContent
    const box = () => screen.getByLabelText('¿Qué entregan y para cuándo?')
    const button = () => screen.getByText('Ver qué me toca').closest('button')!

    it('is whole at first, and two of them leave on their own', () => {
      vi.stubGlobal('matchMedia', () => ({
        matches: false,
        addEventListener: () => {},
        removeEventListener: () => {},
      }))
      vi.useFakeTimers()
      render(<LandingPage />)
      expect(title()).toBe('Son cinco. Laburan cinco.')
      act(() => void vi.advanceTimersByTime(3000))
      expect(title()).toBe('Son cinco. Laburan tres.')
      vi.useRealTimers()
    })

    it('gives you what the others leave', () => {
      render(<LandingPage />)
      expect(title()).toBe('Son cinco. Laburan tres.')
      expect(screen.getByText('Te tocan 27 páginas. 2 por día.')).toBeInTheDocument()
      tap('Juli')
      tap('Fran')
      expect(title()).toBe('Son cinco. Laburás vos.')
      expect(screen.getByText('Te tocan 80 páginas. 5 por día.')).toBeInTheDocument()
      for (const name of ['Juli', 'Fran', 'Nico', 'Cami']) tap(name)
      expect(title()).toBe('Son cinco. Laburan cinco.')
      expect(screen.getByText('Te tocan 16 páginas. 1 por día.')).toBeInTheDocument()
    })

    it('answers the visitor’s own sentence, and asks for what is missing', () => {
      const { container } = render(<LandingPage />)
      const date = exampleDate(studyDayOf(new Date()))
      fireEvent.change(box(), { target: { value: `3 guías de Física para el ${date}` } })
      expect(screen.getByText('Te toca 1 guía.')).toBeInTheDocument()
      const sheets = () => container.querySelectorAll('.lp-piles i').length
      expect(sheets()).toBe(3)
      fireEvent.change(box(), { target: { value: 'tesis para marzo' } })
      expect(screen.getByText('¿Cuánto es? ¿Para cuándo?')).toBeInTheDocument()
      // The piles stay as they were, and there is nothing to take to the demo.
      expect(sheets()).toBe(3)
      expect(button()).toBeDisabled()
    })

    it('puts in the other days what you do not do on the ones off', () => {
      render(<LandingPage />)
      const days = screen.getByLabelText(/^Días para boludear/)
      expect(days).toHaveValue('5')
      fireEvent.change(days, { target: { value: '15' } })
      expect(screen.getByText('Te tocan 27 páginas. 5 por día.')).toBeInTheDocument()
      // One is always left to work.
      expect(days).toHaveAttribute('max', '19')
    })

    it('never says one every one day', () => {
      render(<LandingPage />)
      const date = exampleDate(studyDayOf(new Date()))
      const days = screen.getByLabelText(/^Días para boludear/)
      fireEvent.change(box(), { target: { value: `40 ejercicios de Física para el ${date}` } })
      fireEvent.change(days, { target: { value: '0' } })
      expect(screen.getByText('Te tocan 14 ejercicios. 1 por día.')).toBeInTheDocument()
      fireEvent.change(box(), { target: { value: `15 ejercicios de Física para el ${date}` } })
      expect(screen.getByText(/^Te tocan 5 ejercicios. 1 cada 4 días.$/)).toBeInTheDocument()
    })

    it('takes that plan to the demo', () => {
      render(<LandingPage />)
      tap('Fran')
      const form = button().closest('form')!
      expect(form).toHaveAttribute('action', landingLinks.demo)
      fireEvent.submit(form)
      expect(broughtPlan(studyDayOf(new Date()))).toMatchObject({
        title: 'Proyecto final',
        unit: 'páginas',
        total: 40,
        studyDays: 15,
      })
      bringPlan(null)
    })
  })

  it('changes film with the window, not only on loading', () => {
    let isNarrow = true
    const heard = new Set<() => void>()
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query.includes('reduce') || (query.includes('40em') && isNarrow),
      addEventListener: (_: string, tell: () => void) => heard.add(tell),
      removeEventListener: (_: string, tell: () => void) => heard.delete(tell),
    }))
    render(<LandingPage />)
    const film = () => document.querySelector('video')!.getAttribute('src')
    expect(film()).toBe('/landing/film-tall.mp4')
    isNarrow = false
    act(() => heard.forEach((tell) => tell()))
    expect(film()).toBe('/landing/film.mp4')
  })

  it('downloads nothing of the film until it plays', () => {
    render(<LandingPage />)
    expect(document.querySelector('video')).toHaveAttribute('preload', 'none')
  })

  it('sends "Entrar" to signing in, not to a new account', () => {
    render(<LandingPage />)
    expect(screen.getByRole('link', { name: 'Entrar' })).toHaveAttribute(
      'href',
      '/login?modo=entrar',
    )
  })

  it('can always stop the film, and says what is in it', () => {
    render(<LandingPage />)
    expect(screen.getByLabelText('Reproducir el video')).toBeInTheDocument()
    const video = document.querySelector('video')!
    expect(video).toHaveAccessibleName(/80 páginas/)
    expect(video).not.toHaveAttribute('autoplay')
    expect(video.muted).toBe(true)
  })

  it('takes the finales down from the line, and hangs them again', () => {
    render(<LandingPage />)
    const line = document.querySelector<HTMLElement>('.lp-line')!
    const sheet = (at: number) =>
      within(line).getByText(HUNG[at]!.subject.name).closest('button')!
    expect(sheet(0)).toHaveTextContent('Primero este')
    fireEvent.click(sheet(0))
    expect(screen.getByRole('heading', { name: 'Tres finales colgados.' })).toBeInTheDocument()
    expect(sheet(0)).toBeDisabled()
    expect(sheet(1)).toHaveTextContent('Primero este')
    // Not a mouse: the focus goes to the next one, and from the last to the button.
    expect(sheet(1)).toHaveFocus()
    for (const at of [1, 2, 3]) fireEvent.click(sheet(at))
    expect(screen.getByText('Volver a colgarlos')).toHaveFocus()
    expect(screen.getByRole('heading', { name: 'Ningún final colgado.' })).toBeInTheDocument()
    fireEvent.click(screen.getByText('Volver a colgarlos'))
    expect(sheet(0)).toBeEnabled()
    // The button is gone: the focus is not lost with it.
    expect(sheet(0)).toHaveFocus()
  })

  it('opens a note from its folder, and goes back; and takes a new one', () => {
    render(<LandingPage />)
    const notes = within(document.getElementById('notas')!)
    fireEvent.click(notes.getByRole('button', { name: 'Proyecto final, 3 notas' }))
    fireEvent.click(notes.getByRole('button', { name: 'Demo' }))
    expect(notes.getByRole('heading', { name: 'Demo' })).toBeInTheDocument()
    fireEvent.click(notes.getByRole('button', { name: 'Volver a las carpetas' }))
    expect(notes.getByRole('button', { name: 'Demo' })).toHaveFocus()
    fireEvent.click(notes.getByRole('button', { name: 'Nueva nota en Proyecto final' }))
    expect(notes.getByRole('button', { name: 'Proyecto final, 4 notas' })).toBeInTheDocument()
  })

  it('says next to its button where what you write stays', () => {
    render(<LandingPage />)
    const web = screen.getByRole('heading', { name: 'Web y celu' }).closest('li')!
    expect(web).toHaveTextContent('Lo mismo en la compu y en el celu')
  })

  it('lists every bundled plan with the catalog’s own counts and its source', () => {
    render(<LandingPage />)
    for (const plan of LANDING_PLANS) {
      const item = screen.getByRole('heading', { level: 3, name: plan.program }).closest('li')!
      expect(item).toHaveTextContent(`${plan.version}, ${plan.subjectCount} materias`)
      expect(within(item).getByRole('link', { name: 'Plan oficial' })).toHaveAttribute(
        'href',
        plan.sourceUrl,
      )
      if (!plan.prerequisitesKnown)
        expect(item).toHaveTextContent('sin correlativas publicadas')
    }
  })
})

describe('the finales on the line', () => {
  it('each keep some subject shut: that is what their sheet says', () => {
    expect(HUNG).toHaveLength(4)
    for (const final of HUNG) expect(final.opensToTake.length).toBeGreaterThan(0)
  })
  it('go in the order the app gives them, which counts the ones already sat', () => {
    const rest = finalsLeft(new Set([HUNG[0]!.subject.id])).map((f) => f.subject.id)
    expect(rest.slice(0, 3)).toEqual(HUNG.slice(1).map((f) => f.subject.id))
  })
})
