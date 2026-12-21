import { describe, expect, it } from 'vitest'
import type { CampaignSheet } from './campaign'
import { character, item, sheet } from './fixtures'
import { patchesOverlap, revertPatch } from './patches'
import { formatStat, runOps, SheetError, type SheetOp } from './sheet'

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

  it('editar a mano los turnos de Sick Bay cambia el estado, salvo que se elija otro', () => {
    const edit = (s: ReturnType<typeof sheet>, patch: object) =>
      roundTrip(s, [{ op: 'updateCharacter', id: 'b', patch }])
    const sick = edit(sheet(), { sickBayTurns: 2 })
    expect(sick.next.crew[1]).toMatchObject({ sickBayTurns: 2, status: 'sick-bay' })
    expect(edit(sick.next, { sickBayTurns: 1 }).next.crew[1]!.status).toBe('sick-bay')
    const out = edit(sick.next, { sickBayTurns: 0 })
    expect(out.next.crew[1]).toMatchObject({ sickBayTurns: 0, status: 'active' })
    expect(out.lines).toEqual(['Simon: Sick Bay → En activo, Sick Bay 2 → 0'])
    expect(edit(sick.next, { sickBayTurns: 0, status: 'suspended' }).next.crew[1]!.status).toBe('suspended')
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

describe('descripciones y errores de la hoja', () => {
  it('describe cada tipo de cambio', () => {
    const world = { id: 'w', name: 'Nova', traits: [], licence: 'none' as const, invaded: false }
    const base = sheet({
      worlds: [world],
      rivals: [{ id: 'r', name: 'Krag', enemyType: 'Gangers', worldId: 'w', tracked: false }],
      patrons: [{ id: 'p', type: 'Corporation', worldId: 'w', persistent: false }],
      crew: [character('a', 'Twitch', { isLeader: true })],
    })
    const r = runOps(base, [
      { op: 'updateShip', patch: { name: 'Lucky', type: 'Scout', components: ['Database'] } },
      {
        op: 'updateWorld',
        id: 'w',
        patch: { name: 'Nova Rest', traits: ['Busy markets'], invaded: true, notes: 'x' },
      },
      { op: 'setCurrentWorld', id: 'w' },
      { op: 'updateRival', id: 'r', patch: { name: 'Krag el Rojo' } },
      {
        op: 'updatePatron',
        id: 'p',
        patch: { name: 'Mr. X' },
      },
      { op: 'updateRival', id: 'r', patch: { worldId: '', notes: 'Le debemos' } },
      { op: 'updatePatron', id: 'p', patch: { worldId: '', persistent: true } },
      { op: 'setQuest', quest: { active: true, questRumors: 0, finaleNext: false, offWorld: false } },
      { op: 'setQuest', quest: { active: true, questRumors: 2, finaleNext: true, offWorld: true } },
      { op: 'setFlavor', flavor: { metThrough: 'A previous job', characterizedAs: 'Starport scum' } },
      { op: 'updateSettings', patch: { victory: 'Play 20 campaign turns' } },
      {
        op: 'updateCharacter',
        id: 'a',
        patch: {
          isLeader: false,
          training: ['Pilot Training'],
          notes: 'n',
          botUpgrades: ['speed'],
          class: 'Soldier',
        },
      },
      { op: 'adjustCharacter', id: 'a', field: 'upgradesBought', amount: 1 },
      { op: 'updateItem', itemId: 's1', patch: { name: 'Blade+', uses: 2 } },
      { op: 'setInvaded', worldId: 'w', warBonus: 0 },
      { op: 'setInvaded', worldId: 'w', warBonus: null },
      { op: 'setFlavor', flavor: null },
      { op: 'removeRival', id: 'r' },
      { op: 'removePatron', id: 'p' },
      { op: 'removeWorld', id: 'w' },
      { op: 'setShip', ship: null },
    ])
    expect(r.lines).toEqual([
      'Nave: nombre Nova → Lucky, tipo Scout, componentes: Database',
      'Mundo Nova Rest: nombre Nova → Nova Rest, rasgos: Busy markets, invadido, notas',
      'Mundo actual: Nova Rest',
      'Rival Krag: nombre Krag → Krag el Rojo',
      'Patrón Corporation: nombre — → Mr. X',
      'Rival Krag el Rojo: mundo Nova Rest → sin mundo, notas',
      'Patrón Mr. X: mundo Nova Rest → sin mundo, Persistent',
      'Empieza una Quest',
      'Quest: 2 Quest Rumors, la próxima es la final, en otro mundo',
      'Tripulación: A previous job · Starport scum',
      'Ajustes de la campaña actualizados',
      'Twitch: Class — → Soldier, deja de ser el Líder, Advanced Training: Pilot Training, notas, mejoras de Bot',
      'Twitch: mejoras 0 → 1',
      'Blade: nombre Blade → Blade+, usos — → 2',
      'Invasión de Nova Rest: bonus de guerra +0',
      'Deja de seguirse la invasión de Nova Rest',
      'Sin descripción',
      'Rival eliminado: Krag el Rojo',
      'Patrón eliminado: Mr. X',
      'Mundo quitado: Nova Rest',
      'Nave perdida',
    ])
    expect(runOps(r.next, [{ op: 'setQuest', quest: null }]).lines).toEqual(['Quest terminada'])
    expect(runOps(base, [{ op: 'setShip', ship: { ...base.ship! } }]).lines).toEqual([])
  })

  it('errores por referencias que no existen', () => {
    const s = sheet()
    const bad: SheetOp[] = [
      { op: 'updateShip', patch: { name: 'x' } },
      { op: 'updateCharacter', id: 'x', patch: {} },
      { op: 'removeCharacter', id: 'x' },
      { op: 'moveItem', itemId: 'x' },
      { op: 'updateItem', itemId: 'x', patch: {} },
      { op: 'removeItem', itemId: 'x' },
      { op: 'removeWorld', id: 'x' },
      { op: 'setCurrentWorld', id: 'x' },
      { op: 'updateRival', id: 'x', patch: {} },
      { op: 'removeRival', id: 'x' },
      { op: 'removePatron', id: 'x' },
      { op: 'addCharacter', character: s.crew[0]! },
    ]
    for (const o of bad)
      expect(() => runOps(sheet({ ship: o.op === 'updateShip' ? undefined : s.ship }), [o]), o.op).toThrow(
        SheetError,
      )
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
