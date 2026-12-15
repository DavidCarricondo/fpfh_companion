import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as download from '../../lib/download'
import { routes } from '../../app/routes'
import { resetAppStore, useAppStore } from '../../store/campaign'
import { useUiStore } from '../../store/ui'

const st = () => useAppStore.getState()

beforeEach(() => {
  resetAppStore()
  useUiStore.setState({ toast: null, activeStep: {}, lastTable: {}, inapplicable: 'dim' })
})

function setup() {
  const id = st().createCampaign({
    name: 'Nova Rest',
    settings: { crewSize: 6, difficulty: 'normal', storyTrack: false, battleEvents: false, automation: true },
  })
  const router = createMemoryRouter(routes, { initialEntries: [`/c/${id}/sheet`] })
  render(<RouterProvider router={router} />)
  return id
}

describe('hoja de campaña', () => {
  it('añadir un tripulante con el perfil de su especie, equiparlo y deshacer', async () => {
    const user = userEvent.setup()
    const id = setup()
    await user.click(await screen.findByRole('button', { name: 'Añadir tripulante' }))
    const dialog = screen.getByRole('dialog')
    await user.type(within(dialog).getByLabelText('Nombre'), 'Twitch')
    await user.selectOptions(within(dialog).getByLabelText(/Especie/), "K'Erin")
    await user.click(within(dialog).getByRole('button', { name: 'Guardar' }))

    const c = st().campaigns[id]!.crew[0]!
    expect(c).toMatchObject({ name: 'Twitch', species: "K'Erin", type: 'primary-alien' })
    expect(c.stats).toMatchObject({ reactions: 1, speed: 4, toughness: 4 })
    expect(st().log.at(-1)).toMatchObject({
      kind: 'state-change',
      manual: true,
      text: "Nuevo tripulante: Twitch (K'Erin)",
    })

    // Objeto con perfil de referencia.
    await user.type(screen.getByLabelText('Nombre del objeto', { selector: 'input' }), 'Hand gun')
    await user.click(screen.getAllByRole('button', { name: 'Añadir' })[0]!)
    expect(st().campaigns[id]!.crew[0]!.equipment[0]).toMatchObject({ name: 'Hand gun', kind: 'weapon' })
    expect(screen.getByText('12" · Shots 1 · Damage 0 · Pistol')).toBeInTheDocument()

    // Deshacer desde el aviso.
    await user.click(screen.getByRole('button', { name: 'Deshacer' }))
    expect(st().campaigns[id]!.crew[0]!.equipment).toEqual([])
  })

  it('editar a mano un Patrón y un Rival: entradas concretas en el diario, en el grupo «Hoja»', async () => {
    const user = userEvent.setup()
    const id = st().createCampaign({
      name: 'Nova Rest',
      settings: {
        crewSize: 6,
        difficulty: 'normal',
        storyTrack: false,
        battleEvents: false,
        automation: true,
      },
    })
    st().applySheet({
      campaignId: id,
      ops: [
        { op: 'addPatron', patron: { id: 'p', type: 'Corporation', worldId: '', persistent: false } },
        { op: 'addRival', rival: { id: 'r', name: '', enemyType: 'Gangers', worldId: '', tracked: false } },
      ],
    })
    const router = createMemoryRouter(routes, { initialEntries: [`/c/${id}/sheet?tab=contacts`] })
    render(<RouterProvider router={router} />)
    await user.type(await screen.findByLabelText('Nombre del Patrón'), 'Mr X{Enter}')
    await user.type(screen.getByLabelText('Nombre del Rival'), 'Grises{Enter}')
    await user.click(screen.getByRole('switch', { name: 'Persistent' }))
    expect(
      st()
        .log.slice(-3)
        .map((e) => [e.text, e.manual]),
    ).toEqual([
      ['Patrón Corporation: nombre — → Mr X', true],
      ['Rival Gangers: nombre — → Grises', true],
      ['Patrón Mr X: Persistent', true],
    ])

    await router.navigate(`/c/${id}/log`)
    const group = within(await screen.findByRole('region', { name: 'Turno 1 · Hoja' }))
    expect(group.getByText('Rival Gangers: nombre — → Grises')).toBeInTheDocument()
  })

  it('recursos: un cambio = una entrada; la barra superior los muestra', async () => {
    const user = userEvent.setup()
    const id = setup()
    await user.click(await screen.findByRole('button', { name: 'Créditos: 0' }))
    const input = screen.getByRole('textbox', { name: 'Créditos' })
    await user.clear(input)
    await user.type(input, '12')
    await user.click(screen.getByRole('button', { name: 'Aplicar' }))
    expect(st().campaigns[id]!.credits).toBe(12)
    expect(
      st()
        .log.filter((e) => e.kind === 'state-change')
        .at(-1)!.text,
    ).toBe('Créditos: 0 → 12')
    expect(screen.getByRole('link', { name: /Recursos de la campaña/ })).toHaveTextContent('Créditos 12')
  })

  it('descargar la hoja: todas las secciones marcadas por defecto; se pueden desmarcar', async () => {
    const user = userEvent.setup()
    const spy = vi.spyOn(download, 'downloadText').mockImplementation(() => {})
    setup()
    await user.click(await screen.findByRole('button', { name: 'Descargar hoja' }))
    const dialog = screen.getByRole('dialog')
    const boxes = within(dialog).getAllByRole('checkbox')
    expect(boxes).toHaveLength(7)
    expect(boxes.every((b) => (b as HTMLInputElement).checked)).toBe(true)
    await user.click(within(dialog).getByLabelText('Recursos'))
    await user.click(within(dialog).getByRole('button', { name: 'Descargar' }))
    expect(spy).toHaveBeenCalledOnce()
    const [name, text] = spy.mock.calls[0]!
    expect(name).toMatch(/^hoja-nova-rest-\d{4}-\d{2}-\d{2}\.md$/)
    expect(text).toContain('## Tripulación')
    expect(text).not.toContain('## Recursos')
    spy.mockRestore()
  })
})
