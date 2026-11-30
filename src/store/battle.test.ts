import { beforeEach, describe, expect, it } from 'vitest'
import type { Combatant } from '../engine/battle'
import { buildBackup, duplicateCampaign, parseBackup } from '../db/backup'
import { campaignData } from '../features/backup/exportBackup'
import { canUndo, progressKey, resetAppStore, useAppStore } from './campaign'
import type { CampaignSettings } from './types'

const settings: CampaignSettings = {
  crewSize: 6,
  difficulty: 'normal',
  storyTrack: false,
  battleEvents: true,
  automation: true,
}

const st = () => useAppStore.getState()

const fig = (id: string, side: 'crew' | 'enemy', over: Partial<Combatant> = {}): Combatant => ({
  id,
  side,
  name: id,
  profile: { speed: 4, combat: 0, toughness: 3, weapons: [], reactions: 1 },
  stuns: 0,
  status: 'active',
  activated: false,
  ...over,
})

function setup() {
  const campaignId = st().createCampaign({ name: 'Nova', settings })
  const id = st().startBattle({ campaignId, turn: 1, kind: 'opportunity' })
  st().battleAction(id, { type: 'scenario', patch: { objective: 'Fight Off' }, text: 'Objetivo: Fight Off' })
  st().battleAction(id, { type: 'setCrew', crew: [fig('ana', 'crew'), fig('bo', 'crew')] })
  st().battleAction(id, { type: 'setEnemies', enemies: [fig('e1', 'enemy'), fig('e2', 'enemy')] })
  st().battleAction(id, { type: 'startRounds' })
  return { campaignId, id }
}

describe('batallas en el store', () => {
  beforeEach(() => resetAppStore())

  it('cada acción escribe en el diario con la batalla y la ronda', () => {
    const { id } = setup()
    const entries = st().log.filter((e) => e.battleId === id)
    expect(entries.map((e) => e.text)).toEqual([
      'Batalla abierta: preparación del escenario',
      'Objetivo: Fight Off',
      'Tripulación en la batalla: ana, bo',
      'Fuerza enemiga: 2 figuras',
      'Empieza la batalla · Ronda 1',
    ])
    expect(entries.every((e) => e.kind === 'battle' && e.battlePatch)).toBe(true)
    expect(entries.at(-1)!.round).toBe(1)
  })

  it('los parches son pequeños: activar solo toca a esa figura', () => {
    const { id } = setup()
    st().battleAction(id, { type: 'activate', id: 'ana' })
    const e = st().log.at(-1)!
    expect(e.minor).toBe(true)
    expect(e.battlePatch!.forward.map((p) => p.path.join('.'))).toEqual([`${id}.crew.0.activated`])
  })

  it('deshacer va como una pila: solo la última entrada de la batalla', () => {
    const { id } = setup()
    const a = st().battleAction(id, { type: 'casualty', id: 'e1', by: 'ana' })
    const b = st().battleAction(id, { type: 'stun', id: 'e2', amount: 1 })
    const entry = (x: string) => st().log.find((e) => e.id === x)!
    expect(canUndo(st(), entry(a))).toBe(false)
    expect(canUndo(st(), entry(b))).toBe(true)
    st().undoEntry(a)
    expect(st().battles[id]!.enemies[0]!.status).toBe('casualty')
    st().undoEntry(b)
    st().undoEntry(a)
    expect(st().battles[id]!.enemies[0]!.status).toBe('active')
    expect(st().battles[id]!.firstBloodBy).toBeUndefined()
    expect(st().battles[id]!.casualtiesThisRound).toBe(0)
  })

  it('Stars of the Story marca su uso en la campaña y se deshace con la batalla', () => {
    const { campaignId, id } = setup()
    const e = st().battleAction(id, { type: 'star', star: 'luckyShot' })
    expect(st().campaigns[campaignId]!.starsOfTheStory.luckyShot).toBe(true)
    st().undoEntry(e)
    expect(st().campaigns[campaignId]!.starsOfTheStory.luckyShot).toBe(false)
    expect(st().battles[id]!.starsUsed).toEqual([])
  })

  it('cerrar: entrada resumen y flags de la post-batalla; deshacer los devuelve', () => {
    const { campaignId, id } = setup()
    st().setFlag({ campaignId, turn: 1, flag: 'rival-battle', label: 'x', value: true })
    st().battleAction(id, { type: 'casualty', id: 'e1', by: 'bo' })
    st().battleAction(id, { type: 'casualty', id: 'e2', by: 'ana' })
    st().battleAction(id, { type: 'end', reason: 'enemy-cleared' })
    const sid = st().finishBattle(id, { won: true, heldTheField: true })!
    const summary = st().log.find((e) => e.id === sid)!
    expect(summary).toMatchObject({ summary: true, kind: 'battle' })
    expect(summary.text).toMatch(/^Batalla: enemigo — Ganada · Held the Field · 1 ronda/)
    expect(summary.text).toMatch(/primera baja: bo/)
    const flags = () => st().progress[progressKey(campaignId, 1)]!.flags
    expect(flags()).toMatchObject({
      'battle-won': true,
      'held-the-field': true,
      'patron-job': false,
      'rival-battle': false,
    })
    expect(st().battles[id]!.stage).toBe('done')
    expect(st().finishBattle(id, { won: true, heldTheField: true })).toBeUndefined()

    st().undoEntry(sid)
    expect(st().battles[id]!.stage).toBe('rounds')
    expect(flags()['rival-battle']).toBe(true)
    expect('battle-won' in flags()).toBe(false)
  })

  it('descartar una batalla la borra; deshacer la recupera', () => {
    const { id } = setup()
    st().discardBattle(id)
    expect(st().battles[id]).toBeUndefined()
    st().undoEntry(st().log.at(-1)!.id)
    expect(st().battles[id]!.stage).toBe('rounds')
  })

  it('copia de seguridad: ida y vuelta con batallas; duplicar cambia los ids de batalla y sus parches', () => {
    const { campaignId, id } = setup()
    const data = campaignData(campaignId)!
    expect(data.battles.map((b) => b.id)).toEqual([id])
    const [back] = parseBackup(buildBackup([data], '2026-11-30T00:00:00.000Z'))
    expect(back!.battles).toEqual(data.battles)

    let n = 0
    const dup = duplicateCampaign(back!, () => `new-${++n}`, 'Copia')
    const nb = dup.battles[0]!
    expect(nb.id).not.toBe(id)
    expect(nb.campaignId).toBe(dup.campaign.id)
    const battleEntries = dup.log.filter((e) => e.battleId)
    expect(battleEntries.every((e) => e.battleId === nb.id)).toBe(true)
    expect(battleEntries.every((e) => e.battlePatch!.forward.every((p) => p.path[0] === nb.id))).toBe(true)

    // Importada, la batalla se puede seguir deshaciendo.
    st().importCampaign(dup, 'add')
    st().undoEntry(battleEntries.at(-1)!.id)
    expect(st().battles[nb.id]!.stage).toBe('setup')
  })

  it('borrar la campaña borra sus batallas', () => {
    const { campaignId } = setup()
    st().deleteCampaign(campaignId)
    expect(st().battles).toEqual({})
  })
})
