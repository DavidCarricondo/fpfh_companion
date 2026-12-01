import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { beforeEach, describe, expect, it } from 'vitest'
import { routes } from '../../app/routes'
import { character } from '../../engine/fixtures'
import { progressKey, resetAppStore, useAppStore } from '../../store/campaign'
import { useUiStore } from '../../store/ui'

const st = () => useAppStore.getState()
let id: string

beforeEach(() => {
  resetAppStore()
  useUiStore.setState({ toast: null, activeStep: {}, lastTable: {}, inapplicable: 'dim' })
  id = st().createCampaign({
    name: 'Nova',
    settings: { crewSize: 6, difficulty: 'normal', storyTrack: false, battleEvents: false, automation: true },
  })
  st().applySheet({
    campaignId: id,
    ops: [
      { op: 'setCounter', counter: 'credits', value: 10 },
      {
        op: 'setShip',
        ship: {
          name: 'Nova',
          type: 'Worn freighter',
          hullMax: 30,
          hullDamage: 0,
          debt: 22,
          traits: [],
          components: [],
        },
      },
      ...['Flint', 'Shi', 'Tank', 'Nada', 'Twitch'].map((n, i) => ({
        op: 'addCharacter' as const,
        character: character(`c${i}`, n, {
          equipment: [{ id: `w${i}`, name: 'Hand gun', kind: 'weapon', damaged: false }],
        }),
      })),
      { op: 'addCharacter', character: character('s', 'Simon', { sickBayTurns: 2, status: 'sick-bay' }) },
      {
        op: 'addPatron',
        patron: { id: 'p', type: 'Corporation', worldId: '', persistent: false },
      },
    ],
  })
})

async function openWorld() {
  const user = userEvent.setup()
  const router = createMemoryRouter(routes, { initialEntries: [`/c/${id}/turn`] })
  render(<RouterProvider router={router} />)
  await user.click(await screen.findByRole('tab', { name: /Mundo/ }))
  return user
}

describe('automatismos del turno (v2)', () => {
  it('flags deducidos, inicio del Mundo en un Confirmar, tareas y Find a Patron', async () => {
    const user = await openWorld()
    // F2.12: los flags que salen de la hoja no se preguntan.
    const derived = screen.getByLabelText('Deducido de la hoja')
    expect(within(derived).getByText('¿Hay alguien en la enfermería (Sick Bay)? Sí')).toBeInTheDocument()
    expect(screen.queryByRole('switch', { name: '¿Tienes Rivales?' })).not.toBeInTheDocument()

    // F2.13: mantenimiento + deuda + Sick Bay.
    const start = screen.getByRole('region', { name: 'Inicio del Mundo' })
    expect(within(start).getByText('Mantenimiento: 5 tripulantes → 1 crédito')).toBeInTheDocument()
    await user.click(within(start).getByRole('button', { name: 'Confirmar mantenimiento' }))
    const c = st().campaigns[id]!
    expect(c.credits).toBe(9)
    expect(c.ship!.debt).toBe(23)
    expect(c.crew.find((x) => x.id === 's')!.sickBayTurns).toBe(1)
    const p = st().progress[progressKey(id, 1)]!
    expect(p.checked['world.upkeep.pay']).toEqual([true])
    expect(p.checked['world.upkeep.sick-bay']).toEqual([true])

    // F2.14: tareas (máx. 2) y resolver Find a Patron con su check.
    const tasks = screen.getByRole('region', { name: 'Tareas de la tripulación' })
    await user.selectOptions(within(tasks).getByLabelText('Tarea de Shi'), 'find-patron')
    expect(st().progress[progressKey(id, 1)]!.tasks).toEqual({ c1: 'find-patron' })
    expect(st().log.at(-1)!.text).toBe('Shi → Find a Patron')
    await user.click(within(tasks).getByRole('button', { name: 'Find a Patron: Shi →' }))

    const check = screen.getByRole('region', { name: 'Find a Patron' })
    expect(within(check).getByText('buscadores')).toBeInTheDocument()
    expect(within(check).getByText('Patrones conocidos')).toBeInTheDocument()
    await user.type(within(check).getByLabelText('Resultado D6'), '3')
    expect(within(check).getByText('Un Patrón ofrece trabajo')).toBeInTheDocument()
    await user.click(within(check).getByRole('button', { name: 'Confirmar' }))
    const entry = st().log.at(-1)!
    expect(entry).toMatchObject({
      kind: 'roll',
      check: { id: 'find-patron', natural: 3, total: 5, success: true },
    })
    expect(entry.text).toBe(
      'Find a Patron [3 + 1 buscadores + 1 Patrones conocidos = 5 (≥ 5)]: ✓ Un Patrón ofrece trabajo — Nuevo Patrón: Por determinar',
    )
    expect(st().progress[progressKey(id, 1)]!.checked['world.tasks.find-patron']).toEqual([true])
    expect(
      within(screen.getByLabelText('Deducido de la hoja')).getByText(
        '¿Tienes ofertas de trabajo de Patrón? Sí',
      ),
    ).toBeInTheDocument()
    // B: el Patrón encontrado queda en la hoja, por determinar, y aparece en la tarjeta del mundo.
    expect(st().campaigns[id]!.patrons.map((x) => x.type)).toEqual(['Corporation', 'Por determinar'])
    const world = screen.getByRole('region', { name: 'Mundo actual' })
    expect(within(world).getByText('Patrones locales (2)')).toBeInTheDocument()
    expect(within(world).getByText('Por determinar')).toBeInTheDocument()
  })

  it('tarjeta del mundo actual: rasgos, Rivales y Patrones locales con el plazo del trabajo', async () => {
    st().applySheet({
      campaignId: id,
      ops: [
        {
          op: 'addWorld',
          world: { id: 'w', name: 'Nova Rest', traits: ['Busy markets'], licence: 'none', invaded: false },
          makeCurrent: true,
        },
        { op: 'addWorld', world: { id: 'x', name: 'Lejos', traits: [], licence: 'none', invaded: false } },
        {
          op: 'addRival',
          rival: { id: 'r', name: 'Vex', enemyType: 'Gangers', worldId: 'w', tracked: true },
        },
        { op: 'addRival', rival: { id: 'r2', name: '', enemyType: 'Punks', worldId: 'x', tracked: false } },
        {
          op: 'updatePatron',
          id: 'p',
          patch: {
            worldId: 'w',
            job: { dangerPay: 2, timeTurns: 1, deadlineTurn: 0, hazards: 'Very dangerous' },
          },
        },
        {
          op: 'addPatron',
          patron: {
            id: 'q',
            type: 'Wealthy Individual',
            worldId: 'w',
            persistent: false,
            job: { dangerPay: 1, timeTurns: 2, deadlineTurn: 2 },
          },
        },
      ],
    })
    await openWorld()
    const world = screen.getByRole('region', { name: 'Mundo actual' })
    expect(within(world).getByText('Mundo actual: Nova Rest')).toBeInTheDocument()
    expect(within(world).getByText('Busy markets')).toBeInTheDocument()
    const rivals = within(world).getByRole('list', { name: 'Rivales locales' })
    expect(
      within(rivals)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual(['Vex · Gangers · rastreado'])
    expect(within(world).getByText('Caducado (era hasta el turno 0)')).toBeInTheDocument()
    expect(within(world).getByText('Hazards: Very dangerous')).toBeInTheDocument()
    expect(within(world).getByText('Hasta el turno 2 (este y 1 más)')).toBeInTheDocument()
    expect(within(world).getByRole('link', { name: 'Editar Rivales, Patrones y trabajos' })).toHaveAttribute(
      'href',
      `/c/${id}/sheet?tab=contacts`,
    )
  })

  it('un check con efecto en la hoja se deshace desde el aviso', async () => {
    st().applySheet({ campaignId: id, ops: [{ op: 'setCounter', counter: 'rumors', value: 2 }] })
    const user = await openWorld()
    await user.click(screen.getByRole('button', { name: /Resolver Rumores/ }))
    const check = screen.getByRole('region', { name: 'Resolve Rumors' })
    await user.type(within(check).getByLabelText('Resultado D6'), '2')
    expect(within(check).getByRole('list', { name: 'Cambios en la hoja' })).toHaveTextContent(
      'Empieza una Quest',
    )
    await user.click(within(check).getByRole('button', { name: 'Confirmar' }))
    expect(st().campaigns[id]).toMatchObject({ rumors: 0, quest: { active: true } })
    await user.click(screen.getByRole('button', { name: 'Deshacer' }))
    expect(st().campaigns[id]!.rumors).toBe(2)
    expect(st().campaigns[id]!.quest).toBeUndefined()
  })

  it('post-batalla: resultado, reparto de XP y una mejora', async () => {
    const user = userEvent.setup()
    const router = createMemoryRouter(routes, { initialEntries: [`/c/${id}/turn`] })
    render(<RouterProvider router={router} />)
    await user.click(await screen.findByRole('tab', { name: /Post-batalla/ }))
    const result = screen.getByRole('region', { name: 'Resultado de la batalla' })
    await user.click(within(result).getByRole('checkbox', { name: '¿Ganaste la batalla?' }))
    await user.click(within(result).getByRole('button', { name: 'Anotar en el progreso de victoria' }))
    expect(st().campaigns[id]!.victoryProgress.battlesWon).toBe(1)

    await user.click(screen.getByRole('button', { name: /9\. Experiencia/ }))
    const xp = screen.getByRole('region', { name: 'Experiencia de la batalla' })
    await user.click(within(xp).getByRole('checkbox', { name: 'Flint: fue baja' }))
    await user.selectOptions(within(xp).getByLabelText('Primera baja enemiga'), 'c1')
    await user.click(within(xp).getByRole('button', { name: 'Repartir XP' }))
    const crew = st().campaigns[id]!.crew
    expect(crew.find((c) => c.id === 'c0')!.xp).toBe(1) // baja
    expect(crew.find((c) => c.id === 'c1')!.xp).toBe(4) // ganó + primera baja
    expect(crew.find((c) => c.id === 's')!.xp).toBe(0) // en Sick Bay: no fue
    expect(within(xp).getByRole('button', { name: '✓ XP repartida' })).toBeDisabled()

    const shop = screen.getByRole('region', { name: 'Mejoras de personaje' })
    await user.click(within(shop).getAllByRole('button', { name: 'Speed +1 (5 XP)' })[0]!)
    expect(st().campaigns[id]!.crew.find((c) => c.id === 'c0')!.stats.speed).toBe(4) // Flint: 1 XP, no llega
    expect(within(shop).getAllByRole('button', { name: 'Speed +1 (5 XP)' })[0]).toBeDisabled()
  })
})
