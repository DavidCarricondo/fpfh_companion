import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { ToastHost } from '../../components/ToastHost'
import { getTable } from '../../content'
import { CREATION_TURN } from '../../store/types'
import { canUndo, resetAppStore, useAppStore } from '../../store/campaign'
import { useUiStore } from '../../store/ui'
import { highTechSwaps, leaderOps, savvyRaised } from '../campaign/creation'
import { TablePanel } from './TablePanel'

const st = () => useAppStore.getState()
let id: string

beforeEach(() => {
  resetAppStore()
  useUiStore.setState({ toast: null })
  id = st().createCampaign({
    name: 'Nova',
    settings: { crewSize: 6, difficulty: 'normal', storyTrack: false, battleEvents: false, automation: true },
  })
})

const ctx = () => ({ campaignId: id, turn: CREATION_TURN, phase: 'creation' as const })

async function roll(user: ReturnType<typeof userEvent.setup>, value: string) {
  const input = screen.getByLabelText('Resultado D100')
  await user.clear(input)
  await user.type(input, value)
}

describe('efectos al confirmar una tirada (v2)', () => {
  it('Crew Type crea el tripulante; Background lo completa; deshacer revierte la hoja', async () => {
    const user = userEvent.setup()
    const { unmount } = render(
      <>
        <TablePanel tableId="crew-type" context={ctx()} />
        <ToastHost />
      </>,
    )
    await roll(user, '30')
    const box = screen.getByRole('group', { name: 'Efectos en la hoja' })
    expect(within(box).getByLabelText('Tripulante afectado')).toHaveValue('new')
    await user.type(within(box).getByLabelText('Nombre del tripulante nuevo'), 'Flint')
    expect(within(box).getByText('Nuevo tripulante: Flint (Baseline Human)')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Confirmar' }))
    const flint = st().campaigns[id]!.crew[0]!
    expect(flint).toMatchObject({
      name: 'Flint',
      species: 'Baseline Human',
      stats: { reactions: 1, speed: 4 },
    })
    expect(st().log.at(-1)!.text).toBe(
      'Crew Type Table (D100=30): Baseline Human — Nuevo tripulante: Flint (Baseline Human)',
    )
    unmount()

    // Background: Peaceful, High-Tech Colony (+1 Savvy, +1D6 créditos).
    render(
      <>
        <TablePanel tableId="background" context={ctx()} />
        <ToastHost />
      </>,
    )
    await roll(user, '1')
    const box2 = screen.getByRole('group', { name: 'Efectos en la hoja' })
    expect(within(box2).getByLabelText('Tripulante afectado')).toHaveValue(flint.id)
    expect(screen.getByRole('button', { name: 'Confirmar' })).toBeDisabled()
    expect(within(box2).getByText(/Falta: Tira 1D6 \(créditos\)/)).toBeInTheDocument()
    await user.type(within(box2).getByLabelText('Resultado de 1D6 (créditos)'), '4')
    expect(within(box2).getByRole('list', { name: 'Cambios en la hoja' })).toHaveTextContent(
      'Flint: Background — → Peaceful, High-Tech Colony',
    )
    await user.click(screen.getByRole('button', { name: 'Confirmar' }))
    expect(st().campaigns[id]).toMatchObject({
      credits: 4,
      crew: [{ background: 'Peaceful, High-Tech Colony' }],
    })
    expect(st().campaigns[id]!.crew[0]!.stats.savvy).toBe(1)
    expect(savvyRaised(st().campaigns[id]!.crew[0]!)).toBe(true)

    await user.click(screen.getByRole('button', { name: 'Deshacer' }))
    expect(st().campaigns[id]!.credits).toBe(0)
    expect(st().campaigns[id]!.crew[0]!.background).toBeUndefined()
  })

  it('sin automatismos, la tirada no toca la hoja', async () => {
    st().applySheet({ campaignId: id, ops: [{ op: 'updateSettings', patch: { automation: false } }] })
    const user = userEvent.setup()
    render(<TablePanel tableId="crew-type" context={ctx()} />)
    await roll(user, '30')
    expect(screen.queryByRole('group', { name: 'Efectos en la hoja' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Confirmar' }))
    expect(st().campaigns[id]!.crew).toEqual([])
  })

  it('World Traits escribe el rasgo en el mundo actual y ofrece los dados de su texto', async () => {
    const world = { id: 'w', name: 'Nova', traits: [], licence: 'none' as const, invaded: false }
    st().applySheet({ campaignId: id, ops: [{ op: 'addWorld', world, makeCurrent: true }] })
    const user = userEvent.setup()
    render(<TablePanel tableId="world-traits" context={ctx()} rng={() => 0.5} />)
    await roll(user, '2') // Haze: 1D6+8"
    await user.click(screen.getByRole('button', { name: 'Tirar por mí D6+8' }))
    expect(screen.getByLabelText('Resultado de D6+8')).toHaveTextContent('4 + 8 = 12')
    await user.click(screen.getByRole('button', { name: 'Confirmar' }))
    expect(st().campaigns[id]!.worlds[0]!.traits).toEqual(['Haze'])
  })

  it('los dados que ya pide «Aplicar a la hoja» no se repiten bajo el texto', async () => {
    st().applySheet({ campaignId: id, ops: [{ op: 'addCharacter', character: charBase('a', 'A') }] })
    const user = userEvent.setup()
    render(<TablePanel tableId="background" context={ctx()} />)
    await roll(user, '1')
    expect(screen.queryByRole('group', { name: 'Dados del texto' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('checkbox', { name: 'Aplicar a la hoja' }))
    expect(screen.getByRole('group', { name: 'Dados del texto' })).toBeInTheDocument()
  })

  it('desmarcar "Aplicar a la hoja" anota la tirada sin cambiar la hoja', async () => {
    const user = userEvent.setup()
    render(<TablePanel tableId="crew-type" context={ctx()} />)
    await roll(user, '30')
    await user.click(screen.getByRole('checkbox', { name: 'Aplicar a la hoja' }))
    await user.click(screen.getByRole('button', { name: 'Confirmar' }))
    expect(st().campaigns[id]!.crew).toEqual([])
    expect(st().log.at(-1)!.patch).toBeUndefined()
  })
})

describe('reglas de la creación guiada', () => {
  it('Líder: +1 Luck (no a los Bots) y solo uno', () => {
    st().applySheet({
      campaignId: id,
      ops: [
        { op: 'addCharacter', character: { ...charBase('a', 'A'), type: 'human' } },
        { op: 'addCharacter', character: { ...charBase('b', 'B'), type: 'bot', species: 'Bot' } },
      ],
    })
    st().applySheet({ campaignId: id, ops: leaderOps(st().campaigns[id]!, 'a') })
    expect(st().campaigns[id]!.crew[0]).toMatchObject({ isLeader: true, stats: { luck: 1 } })
    st().applySheet({ campaignId: id, ops: leaderOps(st().campaigns[id]!, 'b') })
    expect(st().campaigns[id]!.crew.map((c) => [c.isLeader, c.stats.luck])).toEqual([
      [false, 0],
      [true, 0],
    ])
  })

  it('cuenta las tiradas de High-tech hechas en lugar de Military Weapon', () => {
    const t = getTable('high-tech-weapon')!
    const base = { campaignId: id, turn: CREATION_TURN, table: t, source: 'manual' as const }
    const res = {
      tableId: t.id,
      dice: [],
      modified: { natural: 10, modifiers: [], raw: 10, total: 10, clamped: false },
      match: { row: t.rows[1]!, rowIndex: 1, range: t.rows[1]!.range as [number, number] },
      next: [],
    }
    const step = {
      id: 'creation.equipment.military',
      phase: 'creation' as const,
      section: '',
      title: '',
      body: '',
      page: 28,
    }
    st().confirmRoll({ ...base, resolution: res, step })
    const parent = st().confirmRoll({
      ...base,
      resolution: res,
      step: { ...step, id: 'creation.character.background' },
    })
    st().confirmRoll({ ...base, resolution: res, step, parentId: parent })
    expect(highTechSwaps(st().log, id)).toBe(1)
    expect(canUndo(st(), st().log.at(-1)!)).toBe(true)
  })
})

function charBase(cid: string, name: string) {
  return {
    id: cid,
    name,
    isLeader: false,
    type: 'human' as const,
    species: 'Baseline Human',
    stats: { reactions: 1, speed: 4, combat: 0, toughness: 3, savvy: 0, luck: 0 },
    xp: 0,
    upgradesBought: 0,
    equipment: [],
    sickBayTurns: 0,
    training: [],
    status: 'active' as const,
  }
}
