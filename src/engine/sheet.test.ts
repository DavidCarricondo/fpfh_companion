import { describe, expect, it } from 'vitest'
import { emptySheet, emptyStats, type CampaignSheet, type Character, type Item } from './campaign'
import { patchesOverlap, revertPatch } from './patches'
import { formatStat, runOps, SheetError, type SheetOp } from './sheet'

const item = (id: string, name = id, over: Partial<Item> = {}): Item => ({
  id,
  name,
  kind: 'weapon',
  damaged: false,
  ...over,
})

export const character = (id: string, name: string, over: Partial<Character> = {}): Character => ({
  id,
  name,
  isLeader: false,
  type: 'human',
  species: 'Baseline Human',
  stats: { ...emptyStats(), reactions: 1, speed: 4, toughness: 3 },
  xp: 0,
  upgradesBought: 0,
  equipment: [],
  sickBayTurns: 0,
  training: [],
  status: 'active',
  ...over,
})

export const sheet = (over: Partial<CampaignSheet> = {}): CampaignSheet => ({
  turn: 3,
  settings: { crewSize: 6, difficulty: 'normal', storyTrack: false, battleEvents: false, automation: true },
  ...emptySheet(),
  credits: 10,
  crew: [character('a', 'Twitch'), character('b', 'Simon', { equipment: [item('w1', 'Colony Rifle')] })],
  stash: [item('s1', 'Blade')],
  ship: {
    name: 'Nova',
    type: 'Worn freighter',
    hullMax: 30,
    hullDamage: 0,
    debt: 22,
    traits: [],
    components: [],
  },
  ...over,
})

/** Aplicar y revertir deja el estado idéntico (spec §12.2, efectos y deshacer). */
function roundTrip(base: CampaignSheet, ops: SheetOp[]) {
  const r = runOps(base, ops)
  expect(revertPatch(r.next, r.patch)).toEqual(base)
  return r
}

describe('operaciones de la hoja', () => {
  it('contadores: fijar, sumar y no bajar de 0', () => {
    const r = roundTrip(sheet(), [
      { op: 'adjustCounter', counter: 'credits', amount: -3 },
      { op: 'setCounter', counter: 'storyPoints', value: 4 },
      { op: 'adjustCounter', counter: 'rumors', amount: -2 },
    ])
    expect(r.next).toMatchObject({ credits: 7, storyPoints: 4, rumors: 0 })
    expect(r.lines).toEqual(['Créditos: 10 → 7', 'Puntos de historia: 0 → 4'])
  })

  it('tripulantes: añadir, editar con desglose, Sick Bay y quitar', () => {
    const r = roundTrip(sheet(), [
      { op: 'addCharacter', character: character('c', 'Nada', { type: 'bot', species: 'Bot' }) },
      { op: 'updateCharacter', id: 'a', patch: { stats: { savvy: 1 }, xp: 2, isLeader: true } },
      { op: 'adjustCharacter', id: 'b', field: 'sickBayTurns', amount: 3 },
      { op: 'adjustCharacter', id: 'a', field: 'combat', amount: 1 },
    ])
    expect(r.next.crew.map((c) => c.name)).toEqual(['Twitch', 'Simon', 'Nada'])
    expect(r.next.crew[1]).toMatchObject({ sickBayTurns: 3, status: 'sick-bay' })
    expect(r.lines).toEqual([
      'Nuevo tripulante: Nada (Bot)',
      'Twitch: Savvy +0 → +1, XP 0 → 2, es el Líder',
      'Simon → Sick Bay 3 turnos',
      'Twitch: Combat Skill +0 → +1',
    ])
    const out = runOps(r.next, [{ op: 'adjustCharacter', id: 'b', field: 'sickBayTurns', amount: -5 }])
    expect(out.next.crew[1]).toMatchObject({ sickBayTurns: 0, status: 'active' })
    expect(out.lines).toEqual(['Simon sale de Sick Bay'])
    expect(roundTrip(r.next, [{ op: 'removeCharacter', id: 'a' }]).next.crew).toHaveLength(2)
  })

  it('objetos: Stash ↔ tripulante, dañar, quitar', () => {
    const r = roundTrip(sheet(), [
      { op: 'addItem', item: item('n1', 'Hand Laser') },
      { op: 'moveItem', itemId: 's1', to: 'a' },
      { op: 'moveItem', itemId: 'w1' },
      { op: 'updateItem', itemId: 'w1', patch: { damaged: true } },
      { op: 'removeItem', itemId: 'n1' },
    ])
    expect(r.next.stash.map((i) => i.id)).toEqual(['w1'])
    expect(r.next.crew[0]!.equipment.map((i) => i.id)).toEqual(['s1'])
    expect(r.lines).toEqual([
      'Hand Laser → Stash',
      'Blade: Stash → Twitch',
      'Colony Rifle: Simon → Stash',
      'Colony Rifle: dañado',
      'Objeto quitado: Hand Laser',
    ])
  })

  it('nave, mundos, Rivales, Patrones, Quest, invasión, Stars y progreso', () => {
    const world = {
      id: 'w',
      name: 'Nova Rest',
      traits: ['Busy markets'],
      licence: 'none' as const,
      invaded: false,
    }
    const r = roundTrip(sheet(), [
      { op: 'adjustShip', field: 'debt', amount: 1 },
      { op: 'updateShip', patch: { traits: ['Armored'] } },
      { op: 'addWorld', world },
      { op: 'updateWorld', id: 'w', patch: { licence: 'required' } },
      { op: 'addRival', rival: { id: 'r', name: '', enemyType: 'Gangers', worldId: 'w', tracked: false } },
      { op: 'updateRival', id: 'r', patch: { tracked: true } },
      { op: 'addPatron', patron: { id: 'p', type: 'Corporation', worldId: 'w', persistent: false } },
      { op: 'setQuest', quest: { active: true, questRumors: 0, finaleNext: false, offWorld: false } },
      { op: 'setInvaded', worldId: 'w', warBonus: 0 },
      { op: 'setStar', star: 'luckyShot', used: true },
      { op: 'adjustVictory', counter: 'battlesWon', amount: 1 },
    ])
    expect(r.next).toMatchObject({
      currentWorldId: 'w',
      ship: { debt: 23, traits: ['Armored'] },
      invadedWorlds: [{ worldId: 'w', warBonus: 0 }],
      victoryProgress: { battlesWon: 1 },
    })
    expect(r.lines).toEqual([
      'Nave: deuda 22 → 23',
      'Nave: rasgos: Armored',
      'Nuevo mundo: Nova Rest (mundo actual)',
      'Mundo Nova Rest: licencia requerida',
      'Nuevo Rival: Gangers',
      'Rival Gangers: rastreado',
      'Nuevo Patrón: Corporation',
      'Empieza una Quest',
      'Invasión de Nova Rest: bonus de guerra +0',
      'Stars of the Story · Lucky shot!: usada',
      'Progreso: batallas ganadas 0 → 1',
    ])
    const after = roundTrip(r.next, [
      { op: 'removeWorld', id: 'w' },
      { op: 'removeRival', id: 'r' },
      { op: 'removePatron', id: 'p' },
      { op: 'setQuest', quest: null },
      { op: 'setShip', ship: null },
    ])
    expect(after.next.currentWorldId).toBeUndefined()
    expect(after.next.ship).toBeUndefined()
  })

  it('una operación sin efecto no genera línea ni parche', () => {
    const r = runOps(sheet(), [{ op: 'moveItem', itemId: 's1' }])
    expect(r.lines).toEqual([])
    expect(r.patch.forward).toEqual([])
  })

  it('referencias rotas lanzan SheetError', () => {
    expect(() => runOps(sheet(), [{ op: 'adjustCharacter', id: 'x', field: 'xp', amount: 1 }])).toThrow(
      SheetError,
    )
    expect(() =>
      runOps(sheet({ ship: undefined }), [{ op: 'adjustShip', field: 'debt', amount: 1 }]),
    ).toThrow('No hay nave')
  })

  it('formato de atributos como en el libro', () => {
    expect(formatStat('speed', 4)).toBe('4"')
    expect(formatStat('combat', 1)).toBe('+1')
    expect(formatStat('savvy', -1)).toBe('−1')
    expect(formatStat('toughness', 3)).toBe('3')
  })
})

describe('solapes de parches (deshacer entradas antiguas)', () => {
  const p = (base: CampaignSheet, ops: SheetOp[]) => runOps(base, ops).patch

  it('mismo contador o mismo tripulante: solapan; distintos: no', () => {
    const s = sheet()
    const credits = p(s, [{ op: 'adjustCounter', counter: 'credits', amount: 1 }])
    const credits2 = p(s, [{ op: 'adjustCounter', counter: 'credits', amount: 2 }])
    const xpA = p(s, [{ op: 'adjustCharacter', id: 'a', field: 'xp', amount: 1 }])
    const xpB = p(s, [{ op: 'adjustCharacter', id: 'b', field: 'xp', amount: 1 }])
    expect(patchesOverlap(credits, credits2)).toBe(true)
    expect(patchesOverlap(credits, xpA)).toBe(false)
    expect(patchesOverlap(xpA, xpB)).toBe(false)
    expect(patchesOverlap(xpA, xpA)).toBe(true)
  })

  it('añadir al final no choca con editar un elemento anterior, pero sí con otro añadido', () => {
    const s = sheet()
    const add = runOps(s, [{ op: 'addCharacter', character: character('c', 'Nada') }])
    const editA = p(add.next, [{ op: 'adjustCharacter', id: 'a', field: 'xp', amount: 1 }])
    const addD = p(add.next, [{ op: 'addCharacter', character: character('d', 'Tank') }])
    expect(patchesOverlap(add.patch, editA)).toBe(false)
    expect(patchesOverlap(add.patch, addD)).toBe(true)
  })

  it('quitar un elemento choca con los que se desplazan', () => {
    const s = sheet({ crew: [character('a', 'A'), character('b', 'B'), character('c', 'C')] })
    const edit = p(s, [{ op: 'adjustCharacter', id: 'c', field: 'xp', amount: 1 }])
    const editFirst = p(s, [{ op: 'adjustCharacter', id: 'a', field: 'xp', amount: 1 }])
    const remove = p(s, [{ op: 'removeCharacter', id: 'b' }])
    expect(patchesOverlap(edit, remove)).toBe(true)
    expect(patchesOverlap(editFirst, remove)).toBe(false)
  })
})
