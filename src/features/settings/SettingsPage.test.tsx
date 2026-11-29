import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { beforeEach, describe, expect, it } from 'vitest'
import { routes } from '../../app/routes'
import { resetAppStore, useAppStore } from '../../store/campaign'
import { DEFAULT_PREFS, sanitizePrefs, useUiStore } from '../../store/ui'

const settings = {
  crewSize: 6,
  difficulty: 'normal',
  storyTrack: false,
  battleEvents: false,
  automation: false,
} as const
const renderAt = (path: string) =>
  render(<RouterProvider router={createMemoryRouter(routes, { initialEntries: [path] })} />)

beforeEach(() => {
  resetAppStore()
  useUiStore.setState({ ...DEFAULT_PREFS, toast: null, activeStep: {} })
})

describe('Ajustes', () => {
  it('tema claro y letra grande se aplican al documento', async () => {
    const user = userEvent.setup()
    renderAt('/settings')
    await user.click(await screen.findByRole('radio', { name: 'Claro' }))
    await user.click(screen.getByRole('radio', { name: 'Grande' }))
    expect(document.documentElement.dataset.theme).toBe('light')
    expect(document.documentElement.dataset.font).toBe('large')
    await user.click(screen.getByRole('radio', { name: 'Oscuro' }))
    expect(document.documentElement.dataset.theme).toBe('dark')
  })

  it('pasos no aplicables y pantalla encendida', async () => {
    const user = userEvent.setup()
    renderAt('/settings')
    await user.click(await screen.findByRole('radio', { name: 'Ocultar' }))
    expect(useUiStore.getState().inapplicable).toBe('hide')
    const wake = screen.getByRole('radiogroup', { name: 'Pantalla siempre encendida' })
    await user.click(within(wake).getByRole('radio', { name: 'Sí' }))
    expect(useUiStore.getState().wakeLock).toBe(true)
    // jsdom no tiene Wake Lock: se avisa.
    expect(screen.getByText(/no permite mantener la pantalla encendida/)).toBeInTheDocument()
  })

  it('borrar todos los datos pide escribir BORRAR', async () => {
    const user = userEvent.setup()
    useAppStore.getState().createCampaign({ name: 'A', settings })
    useUiStore.getState().setPref('theme', 'light')
    renderAt('/settings')
    await user.click(await screen.findByRole('button', { name: 'Borrar todos los datos' }))
    const borrar = screen.getByRole('button', { name: 'Borrar todo' })
    expect(borrar).toBeDisabled()
    await user.type(screen.getByLabelText('Confirmación'), 'borrar')
    await user.click(borrar)
    expect(useAppStore.getState().campaigns).toEqual({})
    expect(useUiStore.getState().theme).toBe('dark')
  })

  it('sanitizePrefs descarta valores raros', () => {
    expect(
      sanitizePrefs({ theme: 'neon', fontSize: 3, wakeLock: 'yes', lastTable: { a: 'b', c: 1 } }),
    ).toEqual({
      ...DEFAULT_PREFS,
      lastTable: { a: 'b' },
    })
    expect(sanitizePrefs({ lastTable: null })).toEqual(DEFAULT_PREFS)
  })
})

describe('Inicio', () => {
  it('archivar y recuperar una campaña', async () => {
    const user = userEvent.setup()
    useAppStore.getState().createCampaign({ name: 'Vieja', settings })
    renderAt('/')
    await user.click(await screen.findByRole('button', { name: 'Archivar' }))
    expect(screen.getByText('Aún no hay campañas.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Archivadas \(1\)/ }))
    await user.click(screen.getByRole('button', { name: 'Recuperar' }))
    expect(screen.queryByRole('button', { name: /Archivadas/ })).not.toBeInTheDocument()
    expect(screen.getByText('Vieja')).toBeInTheDocument()
  })

  it('notas de la campaña en el diario, guardadas al salir del campo', async () => {
    const user = userEvent.setup()
    const id = useAppStore.getState().createCampaign({ name: 'A', settings })
    renderAt(`/c/${id}/log`)
    await user.type(await screen.findByLabelText('Notas de la campaña'), 'Twitch debe 3')
    await user.tab()
    expect(useAppStore.getState().campaigns[id]!.notes).toBe('Twitch debe 3')
  })
})
