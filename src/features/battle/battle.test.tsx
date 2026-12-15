import { render, screen, within } from '@testing-library/react'
import userEvent, { type UserEvent } from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { beforeEach, describe, expect, it } from 'vitest'
import { routes } from '../../app/routes'
import { crewCombatant } from '../../engine/battleSetup'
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
    settings: { crewSize: 6, difficulty: 'normal', storyTrack: false, battleEvents: true, automation: true },
  })
  st().applySheet({
    campaignId: id,
    ops: [
      ...['Flint', 'Shi', 'Tank', 'Nada', 'Twitch', 'Simon'].map((n, i) => ({
        op: 'addCharacter' as const,
        character: character(`c${i}`, n, {
          stats: { reactions: 1, speed: 4, combat: 0, toughness: 3, savvy: i === 3 ? 1 : 0, luck: 0 },
          equipment: [{ id: `w${i}`, name: 'Hand gun', kind: 'weapon', damaged: false }],
        }),
      })),
    ],
  })
})

function open(path = `/c/${id}/turn?tab=battle`) {
  const user = userEvent.setup()
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  render(<RouterProvider router={router} />)
  return { user, router }
}

const panel = (name: string) => within(screen.getByRole('region', { name }))

/** Tira en un panel de tabla con un total y confirma. */
async function rollTable(user: UserEvent, table: string, total: string) {
  const p = panel(table)
  await user.type(p.getByLabelText(/^Resultado (D100|D10|D6|D3)$/), total)
  await user.click(p.getByRole('button', { name: 'Confirmar' }))
}

/** Confirma un check introduciendo los dados uno a uno. */
async function rollCheck(user: UserEvent, check: string, dice: string[]) {
  const p = panel(check)
  const total = p.queryByLabelText(/^Resultado /)
  if (total && dice.length === 1) await user.type(total, dice[0]!)
  else {
    if (total) await user.click(p.getByRole('button', { name: 'Dado a dado' }))
    for (let i = 0; i < dice.length; i++)
      await user.type(p.getByLabelText(`Dado ${i + 1} de ${dice.length}`), dice[i]!)
  }
  await user.click(p.getByRole('button', { name: 'Confirmar' }))
}

describe('asistente de batalla (v3)', () => {
  it('genera una Opportunity completa: condición, objetivo, 7 enemigos con armas, Especialistas y Lugarteniente', async () => {
    const { user } = open()
    await user.click(await screen.findByRole('button', { name: 'Preparar la batalla' }))

    // Ejemplo del libro (p.111): Deployment 32, Notable Sights 74, objetivo 8, enemigo 40 → 55.
    await rollTable(user, 'Deployment Conditions', '32')
    await rollTable(user, 'Notable Sights', '74')
    await rollTable(user, 'Opportunity Mission Objectives', '8')
    await rollTable(user, 'Enemy Encounter Category Table', '40')
    await user.click(panel('Enemy Encounter Category Table').getByRole('button', { name: /Siguiente/ }))
    await rollTable(user, 'Hired Muscle', '55')

    const b = () => Object.values(st().battles)[0]!
    expect(b()).toMatchObject({
      kind: 'opportunity',
      deployment: 'No Condition',
      notableSight: 'Person of interest',
      objective: 'Patrol',
      enemy: { name: 'Feral Mercenaries', numbers: 2, weapons: '2 B' },
    })

    // 2D6 el más alto (3 y 5) + 2 Numbers = 7.
    await rollCheck(user, 'Number of Opponents', ['3', '5'])
    expect(b().forcePlan.count).toBe(7)
    await rollTable(user, 'Enemy Weapons: Weapon 2', '3')
    await rollTable(user, 'Enemy Weapons: Specialist B', '6')
    await rollCheck(user, 'Unique Individual', ['3', '4'])

    await user.click(screen.getByRole('button', { name: 'Generar la fuerza enemiga' }))
    const enemies = b().enemies
    expect(enemies).toHaveLength(7)
    expect(enemies.filter((e) => e.role === 'specialist').map((e) => e.profile.weapons)).toEqual([
      ['Rattle gun'],
      ['Rattle gun'],
    ])
    expect(enemies.find((e) => e.role === 'lieutenant')!.profile).toMatchObject({
      combat: 1,
      weapons: ['Military rifle', 'Blade'],
    })
    expect(screen.getAllByRole('article', { name: /^Feral Mercenaries \d$/ })).toHaveLength(7)

    // Despliegue Aggressive: un grupo; sortear el borde.
    await user.click(screen.getByRole('button', { name: 'Sortear borde' }))
    expect(b().edge).toBeGreaterThanOrEqual(1)

    await user.click(screen.getByRole('button', { name: 'Confirmar tripulación' }))
    expect(b().crew).toHaveLength(6)
    await rollCheck(user, 'Seize the Initiative', ['2', '3'])
    expect(b().initiative).toEqual({ seized: false, acted: [] })

    await user.click(screen.getByRole('button', { name: 'Empezar la batalla →' }))
    expect(b()).toMatchObject({ stage: 'rounds', round: 1, phase: 'reaction' })
    // Las tiradas marcaron los pasos de preparación del turno.
    const checked = st().progress[progressKey(id, 1)]!.checked
    expect(checked['battle.setup.deployment']?.[0]).toBe(true)
    expect(checked['battle.setup.enemy-numbers']?.[0]).toBe(true)
  }, 20_000)

  it('iniciativa tomada: fase de Iniciativa antes de la ronda 1, con registro de quién actuó', async () => {
    const bid = st().startBattle({ campaignId: id, turn: 1, kind: 'opportunity' })
    const act = (a: Parameters<ReturnType<typeof st>['battleAction']>[1]) => st().battleAction(bid, a)
    const c0 = st().campaigns[id]!.crew[0]!
    act({
      type: 'setEnemies',
      enemies: [
        {
          id: 'g1',
          side: 'enemy',
          name: 'Gangers 1',
          profile: { speed: 4, combat: 0, toughness: 3, weapons: [] },
          stuns: 0,
          status: 'active',
          activated: false,
        },
      ],
    })
    act({
      type: 'setCrew',
      crew: [
        {
          id: c0.id,
          side: 'crew',
          name: c0.name,
          refId: c0.id,
          profile: { reactions: 1, speed: 4, combat: 0, toughness: 3, weapons: [] },
          stuns: 0,
          status: 'active',
          activated: false,
        },
      ],
    })
    act({ type: 'initiative', seized: true })
    act({ type: 'startRounds' })

    const { user } = open()
    const box = within(await screen.findByRole('region', { name: 'Iniciativa' }))
    expect(screen.getByText('Antes de la ronda 1')).toBeInTheDocument()
    await user.click(box.getByRole('button', { name: c0.name }))
    expect(st().battles[bid]!.initiative).toEqual({ seized: true, acted: [c0.id] })
    await user.click(screen.getByRole('button', { name: 'Reacción →' }))
    expect(st().battles[bid]).toMatchObject({ round: 1, phase: 'reaction' })
    expect(await screen.findByText('Ronda 1')).toBeInTheDocument()
  })

  it('misión de Patrón con los términos del trabajo a la vista; misión de Rival con su Rival', async () => {
    st().applySheet({
      campaignId: id,
      ops: [
        {
          op: 'addJob',
          job: {
            id: 'j',
            patronType: 'Corporation',
            worldId: '',
            offeredTurn: 1,
            dangerPay: 1,
            status: 'accepted',
            hazards: 'Dangerous Job',
          },
        },
        {
          op: 'addRival',
          rival: { id: 'r', name: 'Los Grises', enemyType: 'Gangers', worldId: '', tracked: false },
        },
      ],
    })
    const bid = st().startBattle({ campaignId: id, turn: 1, kind: 'patron' })
    const { user } = open()
    const job = await screen.findByRole('region', { name: 'Trabajo de Patrón' })
    expect(within(job).getByText('Hazards: Dangerous Job')).toBeInTheDocument()
    expect(within(job).getByText('Increase enemy force numbers by +1.')).toBeInTheDocument()

    await user.click(panel('1. Misión').getByRole('radio', { name: 'Rival' }))
    expect(screen.queryByRole('region', { name: 'Trabajo de Patrón' })).not.toBeInTheDocument()
    await user.selectOptions(screen.getByLabelText('Rival de la misión'), 'r')
    expect(st().battles[bid]!.rivalId).toBe('r')
    expect(screen.getByRole('button', { name: 'Gangers (Rival conocido)' })).toBeInTheDocument()
  })

  it('ronda: Reacción, activación, baja con autor, moral, final y post-batalla planteada', async () => {
    const bid = st().startBattle({ campaignId: id, turn: 1, kind: 'opportunity' })
    const act = (a: Parameters<ReturnType<typeof st>['battleAction']>[1]) => st().battleAction(bid, a)
    act({ type: 'scenario', patch: { objective: 'Fight Off' }, text: 'Objetivo: Fight Off' })
    act({
      type: 'enemyType',
      enemy: {
        tableId: 'criminal-elements',
        name: 'Gangers',
        ai: 'A',
        panic: [1, 2],
        numbers: 2,
        speed: 4,
        combat: 0,
        toughness: 3,
        weapons: '1 A',
        seizeMod: 0,
        fearless: false,
        stubborn: false,
        invasionThreat: false,
      },
    })
    const fig = (fid: string, name: string) => ({
      id: fid,
      side: 'enemy' as const,
      name,
      profile: { speed: 4, combat: 0, toughness: 3, weapons: ['Handgun'] },
      stuns: 0,
      status: 'active' as const,
      activated: false,
    })
    act({ type: 'setEnemies', enemies: [fig('g1', 'Gangers 1'), fig('g2', 'Gangers 2')] })
    const crew = st().campaigns[id]!.crew.slice(0, 2)
    act({
      type: 'setCrew',
      crew: crew.map((c) => ({
        id: c.id,
        side: 'crew' as const,
        name: c.name,
        refId: c.id,
        profile: { reactions: 1, speed: 4, combat: 0, toughness: 3, weapons: ['Hand gun'] },
        stuns: 0,
        status: 'active' as const,
        activated: false,
      })),
    })
    act({ type: 'startRounds' })

    const { user } = open()
    // Reacción: dados 1 y 4; el 1 a Flint (rápida) y el 4 a Shi (lenta).
    const dice = within(await screen.findByRole('group', { name: 'Dados de Reacción' }))
    await user.click(dice.getByRole('button', { name: 'Dados de Reacción: añadir 1' }))
    await user.click(dice.getByRole('button', { name: 'Dados de Reacción: añadir 4' }))
    await user.click(screen.getByRole('radio', { name: 'Dado 1' }))
    await user.click(screen.getByRole('button', { name: /^Flint/ }))
    await user.click(screen.getByRole('radio', { name: 'Dado 4' }))
    await user.click(screen.getByRole('button', { name: /^Shi/ }))
    expect(st().battles[bid]!.crew.map((c) => c.acts)).toEqual(['quick', 'slow'])

    await user.click(screen.getByRole('button', { name: /Acciones rápidas →/ }))
    await user.click(screen.getByRole('button', { name: 'Flint', pressed: false }))
    // Flint abate a Gangers 1.
    const g1 = within(screen.getByText('Gangers 1', { selector: 'span' }).closest('li')!)
    await user.click(g1.getByRole('button', { name: 'Baja' }))
    await user.click(
      within(screen.getByRole('group', { name: 'Quién abatió a Gangers 1' })).getByRole('button', {
        name: 'Flint',
      }),
    )
    expect(st().battles[bid]!.firstBloodBy).toBe(crew[0]!.id)

    await user.click(screen.getByRole('button', { name: /Acciones del enemigo →/ }))
    expect(screen.getByText(/Orden sugerido/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Gangers 2', pressed: false }))
    await user.click(screen.getByRole('button', { name: /Acciones lentas →/ }))
    await user.click(screen.getByRole('button', { name: 'Shi', pressed: false }))
    await user.click(screen.getByRole('button', { name: /Fase final →/ }))

    // Moral: 1 baja → 1 dado; un 2 está en el Panic 1-2 → huye Gangers 2.
    const morale = within(screen.getByRole('region', { name: 'Moral del enemigo' }))
    expect(morale.getByText(/Dados de moral:/).textContent).toMatch(/Dados de moral: 1/)
    await user.click(morale.getByRole('button', { name: 'Dados de moral: añadir 2' }))
    await user.click(morale.getByRole('button', { name: 'Gangers 2' }))
    await user.click(morale.getByRole('button', { name: 'Aplicar la moral' }))
    expect(st().battles[bid]!.enemies[1]!.status).toBe('bailed')

    // Todos los enemigos fuera: fin automático, Held the Field y Fight Off ganado.
    await user.click(screen.getByRole('button', { name: 'Terminar la batalla' }))
    expect(screen.getByRole('checkbox', { name: /Ganada/ })).toBeChecked()
    expect(screen.getByRole('checkbox', { name: /Held the Field/ })).toBeChecked()
    expect(
      screen.getByText((_, el) => el?.tagName === 'LI' && /^Flint: \+4 XP/.test(el.textContent ?? '')),
    ).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Cerrar la batalla y pasar a la post-batalla' }))

    const flags = st().progress[progressKey(id, 1)]!.flags
    expect(flags).toMatchObject({ 'battle-won': true, 'held-the-field': true, 'unique-killed': false })
    const summary = st().log.find((e) => e.summary)!
    expect(summary.text).toMatch(/Ganada · Held the Field · 1 ronda/)

    // La post-batalla arranca con el resumen y la XP ya marcada.
    await user.click(screen.getByRole('link', { name: 'Ir a la post-batalla →' }))
    expect(await screen.findByRole('region', { name: 'Para la post-batalla' })).toBeInTheDocument()
  }, 20_000)

  it('el diario muestra la batalla como una entrada desplegable por rondas', async () => {
    const bid = st().startBattle({ campaignId: id, turn: 1, kind: 'patron' })
    st().battleAction(bid, { type: 'note', text: 'Nota de preparación' })
    const { user } = open(`/c/${id}/log`)
    const item = await screen.findByText(/⚔ Batalla en preparación/)
    await user.click(item)
    expect(screen.getByRole('region', { name: 'Preparación' })).toHaveTextContent('Nota de preparación')
  })

  it('la pestaña Batallas recoge las batallas de la campaña y lleva a la del turno', async () => {
    st().startBattle({ campaignId: id, turn: 1, kind: 'patron' })
    const { user, router } = open(`/c/${id}/battles`)
    const list = within(await screen.findByRole('list', { name: 'Batallas de la campaña' }))
    expect(list.getByText('Turno 1 · Patron')).toBeInTheDocument()
    expect(list.getByText('En preparación')).toBeInTheDocument()
    await user.click(list.getByRole('link', { name: /Seguir con la batalla en el turno/ }))
    expect(router.state.location.search).toBe('?tab=battle')
    expect(await screen.findByRole('tab', { name: /^Batalla\s*prep\./, selected: true })).toBeInTheDocument()
  })

  it('en las rondas, cada figura muestra sus armas y su equipo con el perfil del libro', async () => {
    st().applySheet({
      campaignId: id,
      ops: [
        {
          op: 'addItem',
          to: 'c0',
          item: { id: 'g0', name: 'Battle dress', kind: 'gear', damaged: false },
        },
      ],
    })
    const bid = st().startBattle({ campaignId: id, turn: 1, kind: 'opportunity' })
    const flint = st().campaigns[id]!.crew.find((c) => c.id === 'c0')!
    st().battleAction(bid, { type: 'setCrew', crew: [crewCombatant(flint)] })
    st().battleAction(bid, {
      type: 'addEnemies',
      reason: 'Prueba',
      enemies: [
        {
          id: 'e1',
          side: 'enemy',
          name: 'Gangers 1',
          profile: { speed: 4, combat: 0, toughness: 3, weapons: ['Colony rifle'] },
          rules: 'Leg it',
          stuns: 0,
          status: 'active',
          activated: false,
        },
      ],
    })
    st().battleAction(bid, { type: 'startRounds' })
    open()
    const crew = within(await screen.findByRole('region', { name: 'Tripulación' }))
    expect(crew.getByText(/Battle dress/).closest('li')).toHaveTextContent(/Saving Throw of 5\+/)
    expect(crew.getByText('Hand gun').closest('li')).toHaveTextContent(/Damage|Daño/)
    const enemies = within(screen.getByRole('region', { name: 'Enemigos' }))
    expect(enemies.getByText('Colony rifle').closest('li')).toHaveTextContent(/Daño/)
    expect(enemies.getByText('Reglas especiales')).toBeInTheDocument()
  })
})
