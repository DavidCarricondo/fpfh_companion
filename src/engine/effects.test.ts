import { describe, expect, it } from 'vitest'
import {
  asEffects,
  effectNeeds,
  NEW_CHARACTER,
  planEffects,
  stepEffects,
  UNDETERMINED,
  type EffectDef,
} from './effects'
import { character, item, sheet } from './fixtures'
import { runOps } from './sheet'
import type { TableDef, TableRow } from './types'

const table: TableDef = {
  id: 't',
  name: 'T',
  page: 1,
  dice: 'D100',
  group: 'post-battle',
  verified: true,
  rows: [],
}
const baseline: TableRow = {
  result: 'Baseline Human',
  fields: { reactions: 1, speed: '4"', combat: '+0', toughness: 3, savvy: '+0' },
}

let seq = 0
const newId = () => `id${++seq}`

function plan(row: TableRow, choices = {}, s = sheet()) {
  return planEffects(asEffects(row.effects), { table, row, sheet: s, choices, newId }, baseline)
}

/** Aplica el plan y devuelve el estado y las líneas de vista previa. */
function apply(row: TableRow, choices = {}, s = sheet()) {
  const p = plan(row, choices, s)
  expect(p.missing).toEqual([])
  return { ...runOps(s, p.ops), notes: p.notes }
}

const row = (result: string, effects: EffectDef[], fields?: TableRow['fields']): TableRow => ({
  result,
  effects: effects as unknown as TableRow['effects'],
  ...(fields ? { fields } : {}),
})

describe('efectos de tabla', () => {
  it('pide tripulante y dado cuando hacen falta', () => {
    const serious = row('Serious injury', [{ type: 'sickBay', turns: '1D3+1' }])
    expect(effectNeeds(asEffects(serious.effects), serious)).toMatchObject({
      target: { allowNew: false },
      dice: [{ index: 0, rolled: '1D3', plus: 1, min: 1, max: 3 }],
    })
    expect(plan(serious).missing).toEqual(['Elige el tripulante', 'Tira 1D3 (turnos en Sick Bay)'])
    expect(plan(serious, { target: 'a', dice: { 0: 4 } }).missing).toEqual(['Tira 1D3 (turnos en Sick Bay)'])
    const r = apply(serious, { target: 'a', dice: { 0: 2 } })
    expect(r.next.crew[0]).toMatchObject({ sickBayTurns: 3, status: 'sick-bay' })
    expect(r.lines).toEqual(['Twitch → Sick Bay 3 turnos'])
  })

  it('créditos, puntos de historia y Rumors; con Quest activa, los Rumors van a la Quest', () => {
    const r = apply(
      row('Mix', [
        { type: 'credits', amount: '1D6+2' },
        { type: 'storyPoints', amount: 1 },
        { type: 'rumors', amount: 2 },
      ]),
      { dice: { 0: 4 } },
    )
    expect(r.next).toMatchObject({ credits: 16, storyPoints: 1, rumors: 2 })
    const quest = sheet({ quest: { active: true, questRumors: 1, finaleNext: false, offWorld: false } })
    expect(apply(row('R', [{ type: 'rumors', amount: 1 }]), {}, quest).next.quest?.questRumors).toBe(2)
  })

  it('"2D6 keep highest" pide solo el dado más alto', () => {
    const rare = row('Rare Substance', [{ type: 'credits', amount: '2D6 keep highest' }])
    expect(effectNeeds(asEffects(rare.effects), rare).dice[0]).toMatchObject({ min: 1, max: 6 })
    expect(apply(rare, { dice: { 0: 5 } }).next.credits).toBe(15)
  })

  it('Insanity no recibe puntos de historia (p.65)', () => {
    const s = sheet({ settings: { ...sheet().settings, difficulty: 'insanity' } })
    const r = apply(row('Fame', [{ type: 'storyPoints', amount: 1 }]), {}, s)
    expect(r.next.storyPoints).toBe(0)
    expect(r.notes).toEqual(['Insanity: no se reciben puntos de historia.'])
  })

  it('perfil: crea un tripulante nuevo con el perfil de la fila o hereda el humano', () => {
    const kerin = row("K'Erin", [{ type: 'profile', crewType: 'primary-alien' }], {
      reactions: 1,
      speed: '4"',
      combat: '+0',
      toughness: 4,
      savvy: '+0',
    })
    expect(effectNeeds(asEffects(kerin.effects), kerin).target).toEqual({ allowNew: true })
    const r = apply(kerin, { target: NEW_CHARACTER, name: 'Krag' })
    expect(r.next.crew[2]).toMatchObject({
      name: 'Krag',
      species: "K'Erin",
      type: 'primary-alien',
      stats: { reactions: 1, speed: 4, toughness: 4 },
    })
    const mutant = row('Mutant', [{ type: 'profile', crewType: 'strange' }])
    const m = apply(mutant, { target: 'a' })
    expect(m.next.crew[0]).toMatchObject({ species: 'Mutant', type: 'strange', stats: { toughness: 3 } })
  })

  it('origen y atributos: Background, Motivation y Class', () => {
    const r = apply(
      row('Tech Guild', [
        { type: 'origin', field: 'background' },
        { type: 'stat', stat: 'savvy', amount: 1 },
        { type: 'credits', amount: '1D6' },
      ]),
      { target: 'a', dice: { 2: 3 } },
    )
    expect(r.next.crew[0]).toMatchObject({ background: 'Tech Guild', stats: { savvy: 1 } })
    expect(r.lines).toEqual([
      'Twitch: Background — → Tech Guild',
      'Twitch: Savvy +0 → +1',
      'Créditos: 10 → 13',
    ])
  })

  it('muerte: sin Luck muere; con Luck sobrevive y la pierde (p.121)', () => {
    const dead = row('Death or permanent injury', [{ type: 'death' }])
    expect(apply(dead, { target: 'a' }).next.crew[0]!.status).toBe('dead')
    const lucky = sheet({
      crew: [character('a', 'Twitch', { stats: { ...sheet().crew[0]!.stats, luck: 2 } })],
    })
    const r = apply(dead, { target: 'a' }, lucky)
    expect(r.next.crew[0]).toMatchObject({ status: 'active', stats: { luck: 0 } })
    expect(r.notes[0]).toMatch(/sobrevive/)
  })

  it('objetos: dañar uno elegido, dañar o perder todo, y añadir al Stash o a un tripulante', () => {
    const loss = row('Equipment loss', [{ type: 'damageItem' }])
    expect(plan(loss, { target: 'a' }).missing).toEqual(['Twitch no lleva objetos'])
    expect(plan(loss, { target: 'b' }).missing).toEqual(['Elige el objeto de Simon'])
    expect(apply(loss, { target: 'b', item: 'w1' }).next.crew[1]!.equipment[0]!.damaged).toBe(true)
    const gruesome = row('Gruesome fate', [{ type: 'death' }, { type: 'damageAllEquipment' }])
    expect(apply(gruesome, { target: 'b' }).lines).toEqual([
      'Simon: En activo → Muerto',
      'Colony Rifle: dañado',
    ])
    const s = sheet({ crew: [character('a', 'A', { equipment: [item('x'), item('y')] })] })
    expect(
      apply(row('Miraculous escape', [{ type: 'loseEquipment' }]), { target: 'a' }, s).next.crew[0]!
        .equipment,
    ).toEqual([])
    const laser = row('Hand Laser', [{ type: 'addItem', kind: 'weapon' }])
    expect(effectNeeds(asEffects(laser.effects), laser).itemDestination).toBe(true)
    expect(apply(laser).next.stash.at(-1)).toMatchObject({
      name: 'Hand Laser',
      kind: 'weapon',
      damaged: false,
    })
    expect(apply(laser, { to: 'a' }).next.crew[0]!.equipment[0]!.name).toBe('Hand Laser')
  })

  it('Bots no ganan XP; xpAll da XP a toda la tripulación que no es Bot', () => {
    const s = sheet({ crew: [character('a', 'A'), character('b', 'Bot', { type: 'bot', species: 'Bot' })] })
    const xp = row('X', [{ type: 'xp', amount: 2 }])
    expect(apply(xp, { target: 'b' }, s).notes).toEqual(['Bot es un Bot: no gana XP.'])
    const all = apply(row('All', [{ type: 'xpAll', amount: 1 }]), {}, s)
    expect(all.next.crew.map((c) => c.xp)).toEqual([1, 0])
  })

  it('nave desde la Ship Table: tipo, casco, deuda tirada y rasgos', () => {
    const scout = row('Retired scout ship', [{ type: 'ship' }], {
      debt: '1D6+20',
      hull: 25,
      traits: 'Fuel-efficient',
    })
    const r = apply(scout, { dice: { 0: 3 } }, sheet({ ship: undefined }))
    expect(r.next.ship).toEqual({
      name: '',
      type: 'Retired scout ship',
      hullMax: 25,
      hullDamage: 0,
      debt: 23,
      traits: ['Fuel-efficient'],
      components: [],
    })
  })

  it('Rivales, Patrones, deuda y casco', () => {
    const r = apply(
      row('Mix', [
        { type: 'addRival' },
        { type: 'addPatron' },
        { type: 'hullDamage', amount: '1D6' },
        { type: 'debt', amount: 1 },
      ]),
      { dice: { 2: 4 } },
    )
    expect(r.next.rivals).toHaveLength(1)
    expect(r.next.patrons).toHaveLength(1)
    expect(r.next.ship).toMatchObject({ hullDamage: 4, debt: 23 })
    expect(
      apply(row('H', [{ type: 'hullDamage', amount: 2 }]), {}, sheet({ ship: undefined })).notes,
    ).toEqual(['Sin nave: se ignora daño de casco.'])
  })

  it('Rivales iniciales: la subtabla de enemigo completa el Rival «Por determinar» o crea uno', () => {
    expect(stepEffects('creation.start.rivals', 'hired-muscle')).toEqual([{ type: 'rivalType' }])
    expect(stepEffects('creation.start.rivals', 'enemy-encounter-category')).toEqual([])
    expect(stepEffects('world.battle.enemy', 'hired-muscle')).toEqual([])
    expect(stepEffects(undefined, 'hired-muscle')).toEqual([])

    const gangers = row('Gangers', [{ type: 'rivalType' }])
    const pending = { id: 'r1', name: '', enemyType: UNDETERMINED, worldId: '', tracked: false }
    const known = { id: 'r0', name: 'Vex', enemyType: 'Punks', worldId: '', tracked: false }
    const filled = apply(gangers, {}, sheet({ rivals: [known, pending, { ...pending, id: 'r2' }] }))
    expect(filled.next.rivals.map((r) => r.enemyType)).toEqual(['Punks', 'Gangers', UNDETERMINED])
    expect(filled.lines).toEqual([`Rival ${UNDETERMINED} → Gangers`])

    const created = apply(gangers, {}, sheet({ rivals: [known] }))
    expect(created.next.rivals).toHaveLength(2)
    expect(created.next.rivals[1]).toMatchObject({ enemyType: 'Gangers', tracked: false })
  })

  it('Generar cada oferta: cada tabla de Patrón escribe en la oferta elegida', () => {
    expect(stepEffects('world.jobs.roll', 'patron')).toEqual([{ type: 'job', part: 'patron' }])
    expect(stepEffects('world.jobs.roll', 'danger-pay')).toEqual([{ type: 'job', part: 'dangerPay' }])
    expect(stepEffects('world.jobs.roll', 'patron-conditions')).toEqual([{ type: 'job', part: 'conditions' }])
    expect(stepEffects('world.jobs.roll', 'loot')).toEqual([])
    expect(stepEffects(undefined, 'patron')).toEqual([])

    const offer = {
      id: 'j',
      patronType: UNDETERMINED,
      worldId: 'w1',
      offeredTurn: 3,
      dangerPay: 0,
      status: 'offered' as const,
    }
    const s = sheet({ jobs: [offer] })
    const eff = (part: 'patron' | 'dangerPay' | 'timeFrame' | 'conditions') => [
      { type: 'job' as const, part },
    ]
    // Sin oferta elegida no se puede aplicar.
    expect(plan(row('Corporation', eff('patron')), {}, s).missing).toEqual([
      'Elige la oferta de trabajo (panel del paso)',
    ])

    const typed = apply(row('Corporation', eff('patron')), { job: 'j' }, s)
    expect(typed.next.jobs[0]).toMatchObject({ patronType: 'Corporation', rolled: ['patron'] })
    expect(typed.next.patrons).toEqual([]) // no crea contactos
    expect(typed.lines).toEqual(['Oferta: Corporation'])

    const corp = typed.next
    const pay = apply(row('+3 credits and roll twice', eff('dangerPay')), { job: 'j' }, corp)
    expect(pay.next.jobs[0]).toMatchObject({ dangerPay: 3, payRollTwice: true })
    expect(pay.lines).toEqual(['Corporation: Danger Pay 3, paga con 2 dados'])
    const two = apply(row('+2 credits', eff('dangerPay')), { job: 'j' }, corp)
    expect(two.next.jobs[0]).toMatchObject({ dangerPay: 2 })
    expect(two.next.jobs[0]).not.toHaveProperty('payRollTwice')
    expect(apply(row('+1 credit', eff('dangerPay')), { job: 'j' }, corp).next.jobs[0]!.dangerPay).toBe(1)

    // Time Frame: T = turno actual (3).
    const frames: [string, number | undefined, string][] = [
      ['This campaign turn.', 3, 'Corporation: plazo hasta el turno 3'],
      ['This or the next campaign turn.', 4, 'Corporation: plazo hasta el turno 4'],
      ['This or the following 2 campaign turns.', 5, 'Corporation: plazo hasta el turno 5'],
      ['Any time.', undefined, 'Corporation: sin plazo'],
    ]
    for (const [result, deadline, line] of frames) {
      const r = apply(row(result, eff('timeFrame')), { job: 'j' }, corp)
      expect(r.next.jobs[0]!.deadlineTurn).toBe(deadline)
      expect(r.next.jobs[0]!.rolled).toContain('timeFrame')
      expect(r.lines).toEqual([line])
    }

    const cond = apply(row('Vengeful', eff('conditions')), { job: 'j' }, corp)
    expect(cond.next.jobs[0]).toMatchObject({ conditions: 'Vengeful' })
    expect(cond.lines).toEqual(['Corporation: Conditions → Vengeful'])

    // Contacto aún «Por determinar» (p. ej. de la creación): la tabla Patron fija el tipo en la
    // oferta y en el contacto, y luego se pueden tirar Benefits, Hazards y Conditions.
    const pendingContact = sheet({
      patrons: [{ id: 'p', type: UNDETERMINED, worldId: '', persistent: false }],
      jobs: [{ ...offer, patronId: 'p', rolled: ['patron'] }],
    })
    const both = apply(row('Corporation', eff('patron')), { job: 'j' }, pendingContact)
    expect(both.next.jobs[0]!.patronType).toBe('Corporation')
    expect(both.next.patrons[0]!.type).toBe('Corporation')
    expect(both.lines).toEqual(['Oferta: Corporation', `Patrón ${UNDETERMINED} → Corporation`])

    // La oferta de un contacto ya tiene tipo: la tabla Patron no la cambia.
    const fromContact = sheet({ jobs: [{ ...offer, patronId: 'p', patronType: 'Corporation' }] })
    const kept = plan(row('Secretive Group', eff('patron')), { job: 'j' }, fromContact)
    expect(kept.ops).toEqual([])
    expect(kept.notes[0]).toMatch(/contacto/)
  })
  it('World Traits: el rasgo se anota en el mundo actual, sin repetir', () => {
    expect(stepEffects('travel.arrival.traits', 'world-traits')).toEqual([{ type: 'worldTrait' }])
    expect(stepEffects(undefined, 'world-traits')).toEqual([{ type: 'worldTrait' }])
    const haze = row('Haze', [{ type: 'worldTrait' }])
    const world = { id: 'w', name: 'Nova', traits: [], licence: 'none' as const, invaded: false }
    const one = apply(haze, {}, sheet({ worlds: [world], currentWorldId: 'w' }))
    expect(one.next.worlds[0]!.traits).toEqual(['Haze'])
    expect(one.lines).toEqual(['Mundo Nova: rasgos: Haze'])
    expect(plan(haze, {}, one.next).ops).toEqual([])
    const two = apply(row('Fog', [{ type: 'worldTrait' }]), {}, one.next)
    expect(two.next.worlds[0]!.traits).toEqual(['Haze', 'Fog'])
    // Sin mundo anotado se crea uno.
    const none = apply(haze, {}, sheet({ worlds: [] }))
    expect(none.next.worlds).toMatchObject([{ name: 'Mundo inicial', traits: ['Haze'] }])
    expect(none.next.currentWorldId).toBe(none.next.worlds[0]!.id)
  })
})
