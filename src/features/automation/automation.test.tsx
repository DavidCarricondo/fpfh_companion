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

const panel = (name: string) => within(screen.getByRole('region', { name }))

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
    // Turno 1: el Patrón inicial hace su oferta (p.24).
    expect(within(start).getByText('Oferta de trabajo de tu Patrón inicial Corporation')).toBeInTheDocument()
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
    expect(within(check).getByText('Una oferta de trabajo')).toBeInTheDocument()
    await user.click(within(check).getByRole('button', { name: 'Confirmar' }))
    const entry = st().log.at(-1)!
    expect(entry).toMatchObject({
      kind: 'roll',
      check: { id: 'find-patron', natural: 3, total: 5, success: true },
    })
    expect(entry.text).toBe(
      'Find a Patron [3 + 1 buscadores + 1 Patrones conocidos = 5 (≥ 5)]: ✓ Una oferta de trabajo — Oferta nueva',
    )
    expect(st().progress[progressKey(id, 1)]!.checked['world.tasks.find-patron']).toEqual([true])
    expect(
      within(screen.getByLabelText('Deducido de la hoja')).getByText(
        '¿Tienes ofertas de trabajo de Patrón? Sí',
      ),
    ).toBeInTheDocument()
    // Una oferta no hace al Patrón contacto: los contactos no cambian; la oferta sale en la tarjeta.
    expect(st().campaigns[id]!.patrons.map((x) => x.type)).toEqual(['Corporation'])
    expect(st().campaigns[id]!.jobs).toEqual([
      expect.objectContaining({
        patronId: 'p',
        patronType: 'Corporation',
        status: 'offered',
        offeredTurn: 1,
      }),
      expect.objectContaining({ patronType: 'Por determinar', status: 'offered', offeredTurn: 1 }),
    ])
    const world = screen.getByRole('region', { name: 'Mundo actual' })
    expect(within(world).getByText('Patrones locales (1)')).toBeInTheDocument()
    expect(within(world).getByText('Ofertas de este turno (2)')).toBeInTheDocument()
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
        { op: 'updatePatron', id: 'p', patch: { worldId: 'w' } },
        {
          op: 'addJob',
          job: {
            id: 'j1',
            patronId: 'p',
            patronType: 'Corporation',
            worldId: 'w',
            offeredTurn: 1,
            deadlineTurn: 0,
            dangerPay: 2,
            hazards: 'Very dangerous',
            status: 'offered',
          },
        },
        {
          op: 'addJob',
          job: {
            id: 'j2',
            patronType: 'Wealthy Individual',
            worldId: 'w',
            offeredTurn: 1,
            deadlineTurn: 2,
            dangerPay: 3,
            payRollTwice: true,
            status: 'offered',
          },
        },
        {
          op: 'addJob',
          job: {
            id: 'j3',
            patronType: 'Secretive Group',
            worldId: 'w',
            offeredTurn: 1,
            dangerPay: 1,
            rolled: ['timeFrame'],
            status: 'accepted',
          },
        },
        {
          op: 'addJob',
          job: {
            id: 'j4',
            patronType: 'Lejano',
            worldId: 'x',
            offeredTurn: 1,
            dangerPay: 1,
            status: 'offered',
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
    // Contactos locales, sin trabajo; las ofertas van aparte.
    expect(
      within(within(world).getByRole('list', { name: 'Patrones locales' }))
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual(['Corporation'])
    const offers = within(world).getByRole('list', { name: 'Ofertas de este turno' })
    expect(
      within(offers)
        .getAllByRole('listitem')
        .map((li) => li.firstElementChild!.textContent),
    ).toEqual([
      'Corporation · contacto · Ofrecido',
      'Wealthy Individual · Patrón nuevo · Ofrecido',
      'Secretive Group · Patrón nuevo · Aceptado',
    ])
    expect(within(offers).getByText('Caducado (era hasta el turno 0)')).toBeInTheDocument()
    expect(within(offers).getByText('Hazards: Very dangerous')).toBeInTheDocument()
    expect(within(offers).getByText('Hasta el turno 2 (este y 1 más)')).toBeInTheDocument()
    expect(within(offers).getByText(/\+3, paga con 2 dados/)).toBeInTheDocument()
    expect(within(offers).getByText('Sin plazo')).toBeInTheDocument()
    expect(within(world).getByRole('link', { name: 'Editar Rivales, Patrones y ofertas' })).toHaveAttribute(
      'href',
      `/c/${id}/sheet?tab=contacts`,
    )
  })

  it('trabajo de Patrón de principio a fin: Find a Patron 6 → oferta → aceptar → batalla → cobro → contacto', async () => {
    const user = await openWorld()
    const tasks = screen.getByRole('region', { name: 'Tareas de la tripulación' })
    await user.selectOptions(within(tasks).getByLabelText('Tarea de Shi'), 'find-patron')
    await user.click(within(tasks).getByRole('button', { name: 'Find a Patron: Shi →' }))

    // 6+ con un contacto: una oferta es suya (propuesto al azar; solo hay uno) y la otra, nueva.
    const check = panel('Find a Patron')
    expect(check.getByLabelText('Con 6+, contacto que ofrece una de las dos (al azar)')).toHaveValue('p')
    await user.type(check.getByLabelText('Resultado D6'), '5')
    expect(check.getByText('Dos ofertas: elige uno de los trabajos')).toBeInTheDocument()
    await user.click(check.getByRole('button', { name: 'Confirmar' }))
    const jobs = () => st().campaigns[id]!.jobs
    expect(jobs().map((j) => [j.patronId, j.patronType])).toEqual([
      ['p', 'Corporation'],
      [undefined, 'Por determinar'],
    ])
    expect(st().campaigns[id]!.patrons).toHaveLength(1)

    // Generar la oferta nueva: cada tabla escribe en ella.
    await user.click(screen.getByRole('button', { name: /Generar cada oferta de Patrón/ }))
    const gen = () => panel('Oferta que se genera')
    await user.selectOptions(gen().getByLabelText('Oferta'), jobs()[1]!.id)
    const table = async (button: string, name: string, total: string, change?: string) => {
      await user.click(gen().getByRole('button', { name: button }))
      const t = panel(name)
      await user.type(t.getByLabelText('Resultado D10'), total)
      if (change) expect(t.getByRole('list', { name: 'Cambios en la hoja' })).toHaveTextContent(change)
      await user.click(t.getByRole('button', { name: 'Confirmar' }))
    }
    await table('Tirar en Patron Table ↓', 'Patron Table', '6', 'Oferta: Wealthy Individual')
    await table('Tirar en Danger Pay Table ↓', 'Danger Pay Table', '10', 'Danger Pay 3, paga con 2 dados')
    await table('Tirar en Time Frame Table ↓', 'Time Frame Table', '7', 'plazo hasta el turno 2')
    // Benefits con Wealthy Individual: 5+ → subtabla.
    expect(gen().getByText('5+ (Wealthy Individual)')).toBeInTheDocument()
    await user.type(gen().getByLabelText('D10 de Benefits'), '5')
    await user.click(gen().getByRole('button', { name: 'Confirmar Benefits' }))
    const benefits = panel('Benefits Subtable')
    await user.type(benefits.getByLabelText('Resultado D10'), '8')
    await user.click(benefits.getByRole('button', { name: 'Confirmar' }))
    for (const [cat, n] of [
      ['Hazards', '3'],
      ['Conditions', '2'],
    ] as const) {
      await user.type(gen().getByLabelText(`D10 de ${cat}`), n)
      await user.click(gen().getByRole('button', { name: `Confirmar ${cat}` }))
    }
    expect(st().log.at(-1)!.text).toBe('Wealthy Individual: sin Conditions (D10 2, necesita 8+)')
    expect(jobs()[1]).toMatchObject({
      patronType: 'Wealthy Individual',
      dangerPay: 3,
      payRollTwice: true,
      deadlineTurn: 2,
      benefits: 'Persistent',
      status: 'offered',
    })
    expect(gen().getByText(/Oferta generada/)).toBeInTheDocument()

    // Aceptar la nueva: la del contacto se rechaza, pero el contacto sigue.
    await user.click(screen.getByRole('button', { name: /Aceptar o rechazar el trabajo/ }))
    await user.click(panel('Ofertas de trabajo').getAllByRole('button', { name: 'Aceptar' })[1]!)
    expect(jobs().map((j) => j.status)).toEqual(['rejected', 'accepted'])
    expect(st().campaigns[id]!.patrons.map((x) => x.id)).toEqual(['p'])

    // Post-batalla: trabajo de Patrón, ganado.
    await user.click(screen.getByRole('tab', { name: /Post-batalla/ }))
    await user.click(screen.getByRole('switch', { name: '¿Es un trabajo de Patrón?' }))
    const result = panel('Resultado de la batalla')
    await user.click(result.getByRole('checkbox', { name: '¿Ganaste la batalla?' }))
    await user.click(screen.getByRole('button', { name: /2\. Patrones/ }))
    await user.click(panel('Estado del Patrón').getByRole('button', { name: 'Cumplido' }))
    expect(jobs()[1]).toMatchObject({ status: 'done', attempted: true, resolvedTurn: 1 })

    // Cobro: Danger Pay 3 y «roll twice» (2D6, el más alto).
    await user.click(screen.getByRole('button', { name: /4\. Cobrar/ }))
    const pay = panel('Get Paid')
    expect(pay.getByLabelText('Danger Pay del Patrón')).toHaveTextContent('3')
    const before = st().campaigns[id]!.credits
    await user.type(pay.getByLabelText('Dado 1 de 2'), '2')
    await user.type(pay.getByLabelText('Dado 2 de 2'), '4')
    expect(pay.getByText('Benefit: Persistent — se cobra (aplícalo a mano).')).toBeInTheDocument()
    await user.click(pay.getByRole('button', { name: 'Confirmar' }))
    expect(st().campaigns[id]!.credits).toBe(before + 4 + 3)

    // Estado del Patrón: pasa a contactos, Persistent por su Benefit.
    await user.click(screen.getByRole('button', { name: /2\. Patrones/ }))
    await user.click(
      panel('Estado del Patrón').getByRole('button', { name: 'Añadir a contactos en este mundo' }),
    )
    expect(st().log.map((e) => e.text)).toContain('Wealthy Individual pasa a contactos')
    expect(st().progress[progressKey(id, 1)]!.checked['post.patrons']).toEqual([true])
    expect(st().campaigns[id]!.patrons).toEqual([
      expect.objectContaining({ id: 'p' }),
      expect.objectContaining({ type: 'Wealthy Individual', persistent: true, benefit: 'Persistent' }),
    ])
  }, 20_000)

  it('cobro de un trabajo: términos a la vista, Danger Pay y el Benefit que se cobra', async () => {
    st().applySheet({
      campaignId: id,
      ops: [
        {
          op: 'addJob',
          job: {
            id: 'j',
            patronId: 'p',
            patronType: 'Corporation',
            worldId: '',
            offeredTurn: 1,
            dangerPay: 2,
            status: 'accepted',
            benefits: 'Connections',
            hazards: 'Hot Job',
            conditions: 'Demanding',
          },
        },
      ],
    })
    for (const flag of ['patron-job', 'battle-won'])
      st().setFlag({ campaignId: id, turn: 1, flag, label: flag, value: true })
    const user = userEvent.setup()
    render(<RouterProvider router={createMemoryRouter(routes, { initialEntries: [`/c/${id}/turn`] })} />)
    await user.click(await screen.findByRole('tab', { name: /Post-batalla/ }))
    await user.click(screen.getByRole('button', { name: /4\. Cobrar/ }))
    const card = panel('Trabajo que se cobra')
    expect(card.getByText('Hazards: Hot Job')).toBeInTheDocument()
    expect(card.getByText(/earn an enemy on 1-2/)).toBeInTheDocument()
    expect(card.getByText('Danger Pay is only upon success.')).toBeInTheDocument()
    const paid = panel('Qué se cobra del trabajo')
    expect(paid.getByText(/va sumado en la tirada de Get Paid/)).toBeInTheDocument()
    expect(panel('Get Paid').getByRole('button', { name: 'Tirar por mí' })).toBeInTheDocument()
    await user.click(paid.getByRole('button', { name: 'Connections: +1 Rumor' }))
    expect(st().campaigns[id]!.rumors).toBe(1)
    expect(paid.getByRole('button', { name: '✓ Rumor anotado' })).toBeDisabled()

    // Rivales: Hot Job ya marcado en la tirada.
    await user.click(screen.getByRole('button', { name: /1\. Rivales/ }))
    expect(screen.getByRole('checkbox', { name: 'Hot Job: se vuelven Rivales con 1-2' })).toBeChecked()
  })

  it('Contactos: trabajos de cada Patrón, batallas de cada Rival y misiones de oportunidad', async () => {
    st().applySheet({
      campaignId: id,
      ops: [
        {
          op: 'addRival',
          rival: { id: 'r', name: 'Los Grises', enemyType: 'Gangers', worldId: '', tracked: false },
        },
        {
          op: 'addJob',
          job: {
            id: 'j',
            patronId: 'p',
            patronType: 'Corporation',
            worldId: '',
            offeredTurn: 1,
            dangerPay: 2,
            status: 'failed',
            resolvedTurn: 1,
            benefits: 'Health Insurance',
          },
        },
      ],
    })
    const rb = st().startBattle({ campaignId: id, turn: 1, kind: 'rival' })
    st().battleAction(rb, { type: 'scenario', patch: { rivalId: 'r', objective: 'Fight Off' } })
    const ob = st().startBattle({ campaignId: id, turn: 1, kind: 'opportunity' })
    st().battleAction(ob, { type: 'scenario', patch: { objective: 'Acquire' } })
    const user = userEvent.setup()
    render(
      <RouterProvider
        router={createMemoryRouter(routes, { initialEntries: [`/c/${id}/sheet?tab=contacts`] })}
      />,
    )
    await user.click(await screen.findByText('Trabajos de Corporation (1)'))
    const jobs = within(screen.getByRole('list', { name: 'Trabajos de Corporation' }))
    expect(jobs.getByText(/Turno 1 · Fallido/)).toBeInTheDocument()
    expect(jobs.getByText('Benefits: Health Insurance')).toBeInTheDocument()
    await user.click(screen.getByText('Batallas contra Los Grises (1)'))
    expect(
      within(screen.getByRole('list', { name: 'Batallas contra Los Grises' })).getByText(/Fight Off/),
    ).toBeInTheDocument()
    const opp = within(screen.getByRole('list', { name: 'Misiones de oportunidad' }))
    expect(opp.getByText(/Turno 1 · Acquire/)).toBeInTheDocument()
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
