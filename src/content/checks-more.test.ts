import { describe, expect, it } from 'vitest'
import { VICTORY_CONDITIONS, warnings, worldStartPlan } from '../engine/automation'
import type { CampaignSheet } from '../engine/campaign'
import {
  formatCheckCalc,
  getCheck,
  hasComponent,
  resolveOptions,
  runCheck,
  type CheckContext,
  type CheckRoll,
} from '../engine/checks'
import { character, sheet } from '../engine/fixtures'
import { runOps } from '../engine/sheet'

let seq = 0
const ctx = (
  s: CampaignSheet,
  options: CheckContext['options'] = {},
  extra: Partial<CheckContext> = {},
): CheckContext => ({
  sheet: s,
  options,
  newId: () => `n${++seq}`,
  ...extra,
})
const roll = (natural: number): CheckRoll => ({ natural, dice: [natural] })
function run(
  id: string,
  s: CampaignSheet,
  natural?: number,
  options: CheckContext['options'] = {},
  extra: Partial<CheckContext> = {},
) {
  return runCheck(getCheck(id)!, ctx(s, options, extra), natural === undefined ? undefined : roll(natural))
}
const world = (id = 'w', over = {}) => ({
  id,
  name: 'Nova',
  traits: [],
  licence: 'none' as const,
  invaded: false,
  ...over,
})
const rival = (id: string, over = {}) => ({
  id,
  name: '',
  enemyType: 'Gangers',
  worldId: '',
  tracked: false,
  ...over,
})
const withWorld = (over: Partial<CampaignSheet> = {}) =>
  sheet({ worlds: [world()], currentWorldId: 'w', ...over })

describe('más checks', () => {
  it('flee-invasion: 8+ con Shuttle +2', () => {
    const s = sheet({ ship: { ...sheet().ship!, components: ['Shuttle'] } })
    expect(hasComponent(s, 'shuttle')).toBe(true)
    expect(run('flee-invasion', s, 6).outcome!.success).toBe(true)
    expect(run('flee-invasion', sheet(), 6).outcome!.success).toBe(false)
  })

  it('rival-follows: 5+ se muda al mundo actual; si no, se queda', () => {
    const s = withWorld({ rivals: [rival('r', { worldId: 'old' })] })
    expect(run('rival-follows', s, 5).missing).toEqual(['Elige el Rival'])
    expect(run('rival-follows', s, 5, { rival: 'r' }).outcome!.ops).toEqual([
      { op: 'updateRival', id: 'r', patch: { worldId: 'w' } },
    ])
    expect(run('rival-follows', s, 4, { rival: 'r' }).outcome).toMatchObject({
      success: false,
      label: 'Gangers se queda atrás',
    })
  })

  it('licence: 5-6 la exige; sin mundo no se puede', () => {
    expect(run('licence', sheet(), 5).missing).toEqual(['Anota antes el mundo actual en la hoja'])
    expect(run('licence', withWorld(), 6).outcome!.ops).toEqual([
      { op: 'updateWorld', id: 'w', patch: { licence: 'required' } },
    ])
    expect(run('licence', withWorld(), 2).outcome!.ops).toBeUndefined()
    expect(run('forge-licence', withWorld(), 2, {}).missing).toEqual(['Elige quién lo intenta'])
    const broker = withWorld({ crew: [character('a', 'A', { training: ['Broker training'] })] })
    expect(run('forge-licence', broker, 5, { character: 'a' }).total).toBe(6)
  })

  it('upkeep: se puede saltar (ration packs, supplies)', () => {
    expect(run('upkeep', sheet(), undefined, { skip: true }).outcome).toMatchObject({
      success: true,
      label: 'Sin mantenimiento este turno',
    })
    const high = sheet({ worlds: [world('w', { traits: ['High cost'] })], currentWorldId: 'w' })
    expect(run('upkeep', high).outcome!.notes).toContain('High cost: +2 tripulantes')
  })

  it('find-patron y recruit: Broker training y Empath', () => {
    const s = sheet({
      crew: [
        character('a', 'A', { training: ['Broker training'] }),
        character('e', 'E', { species: 'Empath' }),
      ],
    })
    const tasks = { a: 'find-patron' as const, e: 'find-patron' as const }
    expect(run('find-patron', s, 1, {}, { tasks }).total).toBe(1 + 2 + 1 + 1)
    const six = sheet({
      crew: Array.from({ length: 6 }, (_, i) =>
        character(`c${i}`, `C${i}`, i === 0 ? { species: 'Empath' } : {}),
      ),
    })
    expect(run('recruit', six, 4, {}, { tasks: { c0: 'recruit' } }).total).toBe(6)
  })

  it('track: localiza al Rival elegido', () => {
    const s = sheet({ rivals: [rival('r')] })
    expect(run('track', s, 5).missing).toEqual(['Elige el Rival'])
    expect(run('track', s, 5, { rival: 'r' }).outcome!.ops).toEqual([
      { op: 'updateRival', id: 'r', patch: { tracked: true } },
    ])
    expect(run('track', s, 4, { rival: 'r' }).outcome!.success).toBe(false)
  })

  it('rumors-to-quest: no aplica en una Quest ni sin Rumors', () => {
    expect(run('rumors-to-quest', sheet(), 1).missing).toEqual(['No tienes Rumors'])
    const q = sheet({
      rumors: 2,
      quest: { active: true, questRumors: 0, finaleNext: false, offWorld: false },
    })
    expect(run('rumors-to-quest', q, 1).missing).toEqual(['Ya estás en una Quest'])
  })

  it('unique-individual: +1 Interested Parties y Hardcore; Insanity siempre, 11-12 dos', () => {
    const hard = sheet({ settings: { ...sheet().settings, difficulty: 'hardcore' } })
    expect(run('unique-individual', hard, 7, { interested: true }).outcome!.success).toBe(true)
    expect(run('unique-individual', sheet(), 8).outcome!.success).toBe(false)
    const ins = sheet({ settings: { ...sheet().settings, difficulty: 'insanity' } })
    expect(run('unique-individual', ins, 11).outcome!.label).toBe('Dos Unique Individuals')
    expect(run('unique-individual', ins, 3).outcome!.label).toMatch(/Un Unique/)
  })

  it('rival-status: con un Rival, 4+ lo elimina; si no, deja de estar rastreado; sin Rival, un 1 crea uno', () => {
    const s = sheet({ rivals: [rival('r', { tracked: true })] })
    expect(run('rival-status', s, 2, { rival: 'r', unique: true }).outcome!.ops).toEqual([
      { op: 'removeRival', id: 'r' },
    ])
    expect(run('rival-status', s, 1, { rival: 'r' }).outcome!.ops).toEqual([
      { op: 'updateRival', id: 'r', patch: { tracked: false } },
    ])
    expect(run('rival-status', sheet(), 1).outcome!.ops![0]).toMatchObject({ op: 'addRival' })
    expect(run('rival-status', sheet(), 2).outcome).toMatchObject({ success: true, label: 'Os dejan en paz' })
  })

  it('rival-status con Hot Job: un 1-2 crea un Rival (marcado si el trabajo lo tiene)', () => {
    const s = sheet({
      jobs: [
        {
          id: 'j',
          patronType: 'Corporation',
          worldId: 'w',
          offeredTurn: 1,
          dangerPay: 1,
          status: 'accepted',
          hazards: 'Hot Job',
        },
      ],
    })
    const flags = { 'patron-job': true }
    const r = run('rival-status', s, 2, {}, { flags })
    expect(r.threshold).toBe('1-2 = nuevo Rival')
    expect(r.outcome!.ops![0]).toMatchObject({ op: 'addRival' })
    expect(run('rival-status', s, 3, {}, { flags }).outcome!.success).toBe(true)
    expect(run('rival-status', sheet(), 2).outcome!.success).toBe(true)
  })

  it('quest-progress e invasion: resultados bajos', () => {
    expect(run('quest-progress', sheet(), 3).missing).toEqual(['No hay una Quest activa'])
    const q = sheet({ quest: { active: true, questRumors: 0, finaleNext: false, offWorld: false } })
    expect(run('quest-progress', q, 3, { won: true }).outcome!.success).toBe(false)
    expect(run('invasion', sheet(), 9).missing).toEqual(['Anota antes el mundo actual en la hoja'])
    expect(run('invasion', withWorld(), 8).outcome!.success).toBe(true)
    const ins = withWorld({ settings: { ...sheet().settings, difficulty: 'insanity' } })
    expect(run('invasion', ins, 6, { 'war-rumors': true }).total).toBe(11)
  })

  it('advanced-training: 1 crédito y 2D6 ≥ 4', () => {
    expect(run('advanced-training', sheet({ credits: 0 }), 4).missing).toEqual([
      'Elige quién lo solicita',
      'Hace falta 1 crédito para la solicitud',
    ])
    const r = run('advanced-training', sheet(), 4, { character: 'a' })
    expect(r.outcome).toMatchObject({
      success: true,
      ops: [{ op: 'adjustCounter', counter: 'credits', amount: -1 }],
    })
    expect(run('advanced-training', sheet(), 3, { character: 'a' }).outcome!.success).toBe(false)
  })

  it('galactic-war: elige planeta; 5-7 sin cambios', () => {
    const s = sheet({
      invadedWorlds: [
        { worldId: 'a', warBonus: 0 },
        { worldId: 'b', warBonus: 0 },
      ],
    })
    expect(run('galactic-war', s, 6).missing).toEqual(['Elige el planeta'])
    expect(run('galactic-war', s, 6, { world: 'a' }).outcome!.label).toBe('Contested: sin cambios')
  })

  it('starting-credits: 1 por tripulante; cálculo sin tirada', () => {
    const r = run('starting-credits', sheet())
    expect(r.outcome!.ops).toEqual([{ op: 'adjustCounter', counter: 'credits', amount: 2 }])
    expect(formatCheckCalc(r)).toBe('')
    expect(getCheck('nada')).toBeUndefined()
  })

  it('resolveOptions aplica los valores por defecto', () => {
    const def = getCheck('get-paid')!
    const r = resolveOptions(
      def,
      ctx(sheet(), {}, { flags: { 'battle-won': true, 'invasion-battle': false } }),
    )
    expect(r.options).toMatchObject({
      won: true,
      rival: false,
      finale: false,
      invasion: false,
      'danger-pay': 0,
      'roll-twice': false,
    })
    const patron = sheet({
      jobs: [
        {
          id: 'j',
          patronType: 'Corp',
          worldId: '',
          offeredTurn: 3,
          deadlineTurn: 9,
          dangerPay: 2,
          status: 'accepted',
        },
      ],
    })
    expect(
      resolveOptions(def, ctx(patron, {}, { flags: { 'patron-job': true } })).options['danger-pay'],
    ).toBe(2)
  })
})

describe('más automatismos', () => {
  it('todas las condiciones de victoria se pueden medir', () => {
    const s = sheet({
      turn: 30,
      victoryProgress: { battlesWon: 4, questsCompleted: 2, uniqueKills: 1 },
      crew: [character('a', 'A', { upgradesBought: 3 })],
    })
    const values = Object.fromEntries(VICTORY_CONDITIONS.map((v) => [v.id, v.measure(s)]))
    expect(values).toMatchObject({
      'turns-20': 29,
      'quests-3': 2,
      'wins-20': 4,
      'uniques-10': 1,
      'upgrade-1': 3,
      'upgrade-3': 0,
      'challenging-50': 0,
    })
  })

  it('inicio del Mundo sin créditos suficientes ni deuda; sin avisos con todo en orden', () => {
    const plan = worldStartPlan(sheet({ credits: 0, ship: { ...sheet().ship!, debt: 0 } }), () => 'x')
    expect(plan.ops).toEqual([])
    expect(plan.notes[0]).toMatch(/^Falta 1 crédito/)
    const ok = sheet({
      crew: [
        character('a', 'A', { equipment: [{ id: 'w', name: 'Blade', kind: 'weapon', damaged: false }] }),
      ],
      ship: { ...sheet().ship!, debt: 0 },
    })
    expect(warnings(ok)).toEqual([])
    expect(runOps(ok, plan.ops).lines).toEqual([])
  })
})
