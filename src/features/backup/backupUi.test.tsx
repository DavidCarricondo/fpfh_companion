import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { routes } from '../../app/routes'
import { buildBackup } from '../../db/backup'
import { progressKey, resetAppStore, useAppStore } from '../../store/campaign'
import type { CampaignSettings } from '../../store/types'
import { useUiStore } from '../../store/ui'
import { campaignData } from './exportBackup'

const settings: CampaignSettings = {
  crewSize: 6,
  difficulty: 'normal',
  storyTrack: false,
  battleEvents: false,
  automation: false,
}
const st = () => useAppStore.getState()

const renderAt = (path: string) => {
  render(<RouterProvider router={createMemoryRouter(routes, { initialEntries: [path] })} />)
}

/** Captura lo que se descargaría. */
function captureDownloads() {
  const files: { name: string; blob: Blob }[] = []
  let last: Blob | undefined
  vi.stubGlobal(
    'URL',
    Object.assign(URL, {
      createObjectURL: (b: Blob) => {
        last = b
        return 'blob:x'
      },
      revokeObjectURL: () => {},
    }),
  )
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    files.push({ name: this.download, blob: last! })
  })
  return files
}

beforeEach(() => {
  resetAppStore()
  useUiStore.setState({ toast: null, activeStep: {}, lastTable: {}, inapplicable: 'dim' })
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('Nuevo turno', () => {
  it('avisa de lo pendiente, sube el turno, recuerda el punto de historia y se deshace', async () => {
    const user = userEvent.setup()
    const id = st().createCampaign({ name: 'Nova', settings })
    st().newTurn(id) // turno 2
    renderAt(`/c/${id}/turn`)
    await user.click(await screen.findByRole('button', { name: 'Nuevo turno' }))
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByText('Queda por hacer:')).toBeInTheDocument()
    expect(within(dialog).getByText('Batalla: sin cerrar')).toBeInTheDocument()
    expect(within(dialog).getByText(/Mundo: \d+ pasos/)).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Empezar igualmente' }))

    expect(st().campaigns[id]!.turn).toBe(3)
    expect(screen.getByRole('link', { name: 'Turno 3' })).toBeInTheDocument()
    expect(screen.getByText(/Turno 3: \+1 punto de historia/)).toBeInTheDocument()
    // El paso del punto de historia aparece aplicable en el turno 3.
    const rep = screen.getByRole('button', { name: /\+1 punto de historia/ })
    expect(rep.closest('li')).not.toHaveClass('opacity-40')

    await user.click(screen.getByRole('button', { name: 'Deshacer' }))
    expect(st().campaigns[id]!.turn).toBe(2)
  })
})

describe('copias de seguridad', () => {
  it('exportar desde el diario descarga el JSON y quita el recordatorio', async () => {
    const user = userEvent.setup()
    const files = captureDownloads()
    const id = st().createCampaign({ name: 'Nova Rest', settings })
    for (let i = 0; i < 4; i++) st().newTurn(id) // turno 5, sin copia
    renderAt(`/c/${id}/log`)
    expect(await screen.findByRole('button', { name: /Sin copia de seguridad/ })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Exportar JSON' }))
    expect(files[0]!.name).toMatch(/^fpc-backup-nova-rest-\d{4}-\d{2}-\d{2}\.json$/)
    const json = JSON.parse(await files[0]!.blob.text())
    expect(json).toMatchObject({ app: 'fpc', schemaVersion: 4, campaign: { id, turn: 5 } })
    expect(st().campaigns[id]!.lastBackup?.turn).toBe(5)
    expect(screen.queryByRole('button', { name: /Sin copia/ })).not.toBeInTheDocument()
  })

  it('importar: campaña nueva, y si ya existe, sustituir o duplicar', async () => {
    const user = userEvent.setup()
    const id = st().createCampaign({ name: 'Nova', settings })
    st().setFlag({ campaignId: id, turn: 1, flag: 'has-rivals', label: 'R', value: true })
    const file = new File([buildBackup([campaignData(id)!], '2026-11-28T00:00:00.000Z')], 'copia.json', {
      type: 'application/json',
    })
    st().deleteCampaign(id)
    renderAt('/')
    const input = await screen.findByLabelText('Archivo de copia de seguridad')

    await user.upload(input, file)
    expect(await screen.findByText('Campaña importada.')).toBeInTheDocument()
    expect(st().progress[progressKey(id, 1)]!.flags).toEqual({ 'has-rivals': true })

    // Otra vez: ya existe → duplicar.
    await user.upload(input, file)
    await user.click(await screen.findByRole('button', { name: 'Importar como copia' }))
    const names = Object.values(st().campaigns).map((c) => c.name)
    expect(names.sort()).toEqual(['Nova', 'Nova (copia)'])

    // Y sustituir.
    st().renameCampaign(id, 'Cambiada')
    await user.upload(input, file)
    await user.click(await screen.findByRole('button', { name: 'Sustituir' }))
    expect(st().campaigns[id]!.name).toBe('Nova')
    expect(Object.keys(st().campaigns)).toHaveLength(2)
  })

  it('un archivo no válido muestra el motivo', async () => {
    const user = userEvent.setup()
    renderAt('/')
    const input = await screen.findByLabelText('Archivo de copia de seguridad')
    await user.upload(input, new File(['{"app":"otra"}'], 'x.json', { type: 'application/json' }))
    expect(await screen.findByText(/no es una copia de Five Parsecs Companion/)).toBeInTheDocument()
  })

  it('borrar ofrece exportar antes', async () => {
    const user = userEvent.setup()
    const files = captureDownloads()
    st().createCampaign({ name: 'Nova', settings })
    renderAt('/')
    await user.click(await screen.findByRole('button', { name: 'Borrar' }))
    await user.click(screen.getByRole('button', { name: 'Exportar copia antes de borrar' }))
    expect(files).toHaveLength(1)
  })
})
