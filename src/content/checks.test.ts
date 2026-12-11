import { describe, expect, it } from 'vitest'
import { getTable } from './index'
import { courseOps, courseOptions, upgradeOps, upgradeOptions } from '../engine/advancement'
import { stateFlags, victoryProgress, warnings, worldStartPlan } from '../engine/automation'
import { jobDeadline } from '../engine/jobs'
import type { JobOffer } from '../engine/campaign'
import type { CampaignSheet } from '../engine/campaign'
import {
  battleXp,
  CHECKS,
  enemyNumbersDice,
  formatCheckLine,
  getCheck,
  KNOWN_CHECKS,
  resolveOptions,
  runCheck,
  upkeepCost,
  type CheckContext,
  type CheckRoll,
  type TaskId,
} from '../engine/checks'
import { character, item, sheet } from '../engine/fixtures'
import { UNDETERMINED } from '../engine/effects'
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
const roll = (natural: number, dice: number[] = [natural]): CheckRoll => ({ natural, dice })
const check = (id: string) => getCheck(id)!

function run(
  id: string,
  s: CampaignSheet,
  natural?: number,
  options: CheckContext['options'] = {},
  extra: Partial<CheckContext> = {},
) {
  return runCheck(check(id), ctx(s, options, extra), natural === undefined ? undefined : roll(natural))
}

const offer = (id: string, over: Partial<JobOffer> = {}): JobOffer => ({
  id,
  patronType: 'Corporation',
  worldId: '',
  offeredTurn: 3,
  dangerPay: 2,
  status: 'offered',
  ...over,
})

const crew = (n: number, over = {}) => Array.from({ length: n }, (_, i) => character(`c${i}`, `C${i}`, over))

describe('checks (§9.1)', () => {
  it('todos los de la spec existen, con página y fórmula', () => {
    for (const id of [
      'flee-invasion',
      'rival-follows',
      'licence',
      'forge-licence',
      'upkeep',
      'ship-debt',
      'find-patron',
      'recruit',
      'track',
      'repair',
      'rumors-to-quest',
      'rivals-attack',
      'enemy-numbers',
      'unique-individual',
      'seize-initiative',
      'rival-status',
      'quest-progress',
      'get-paid',
      'invasion',
      'advanced-training',
      'galactic-war',
    ])
      expect(KNOWN_CHECKS).toContain(id)
    for (const c of CHECKS) expect(c.formula.length).toBeGreaterThan(10)
  })

  it('upkeep: ejemplos del libro (5 → 1 crédito, 8 → 3) y sin contar Sick Bay (p.76)', () => {
    expect(upkeepCost(sheet({ crew: crew(5) })).cost).toBe(1)
    expect(upkeepCost(sheet({ crew: crew(8) })).cost).toBe(3)
    const s = sheet({ crew: [...crew(7), character('s', 'S', { status: 'sick-bay', sickBayTurns: 2 })] })
    expect(upkeepCost(s).cost).toBe(2)
    const lq = sheet({ crew: crew(8), ship: { ...sheet().ship!, components: ['Living Quarters'] } })
    expect(upkeepCost(lq)).toMatchObject({ counted: 6, cost: 1 })
    const r = run('upkeep', sheet({ crew: crew(8), credits: 2 }))
    expect(r.outcome).toMatchObject({ success: false, label: '8 tripulantes: 3 créditos (faltan 1)' })
    expect(r.outcome!.ops).toEqual([{ op: 'adjustCounter', counter: 'credits', amount: -2 }])
  })

  it('find-patron: ejemplo de p.86 (1 buscador + 2 Patrones, un 2 → 5: una oferta, sin contactos nuevos)', () => {
    const s = sheet({
      currentWorldId: 'w',
      patrons: [
        { id: 'p1', type: 'Corporation', worldId: 'w', persistent: false, benefit: 'Connections' },
        { id: 'p2', type: 'Local Government', worldId: 'w', persistent: false },
      ],
    })
    const r = run('find-patron', s, 2, {}, { tasks: { a: 'find-patron' } })
    expect(r.total).toBe(5)
    expect(r.outcome).toMatchObject({ success: true, label: 'Una oferta de trabajo' })
    const fresh = {
      op: 'addJob',
      job: expect.objectContaining({
        patronType: UNDETERMINED,
        worldId: 'w',
        offeredTurn: 3,
        status: 'offered',
        dangerPay: 0,
      }),
    }
    expect(r.outcome!.ops).toEqual([fresh])
    expect((r.outcome!.ops![0] as { job: object }).job).not.toHaveProperty('patronId')
    // Una oferta no hace al Patrón contacto (pp.77, 119).
    expect(runOps(s, r.outcome!.ops!).next.patrons).toHaveLength(2)
    expect(run('find-patron', s, 1).outcome!.ops).toEqual([])
  })

  it('find-patron 6+: con contactos, una oferta es de un contacto (el elegido) y otra nueva', () => {
    const s = sheet({
      currentWorldId: 'w',
      patrons: [
        { id: 'p1', type: 'Corporation', worldId: 'w', persistent: false, benefit: 'Connections' },
        { id: 'p2', type: 'Local Government', worldId: 'w', persistent: false },
        { id: 'p3', type: 'Secretive Group', worldId: 'lejos', persistent: false },
      ],
    })
    const def = check('find-patron')
    const contact = def.options!.find((o) => o.id === 'contact')!
    expect(contact.kind === 'choice' && contact.random).toBe(true)
    expect(contact.kind === 'choice' && contact.choices(ctx(s)).map((c) => c.id)).toEqual(['p1', 'p2'])

    const two = run('find-patron', s, 3, { spend: 1, contact: 'p1' }).outcome!
    expect(two.label).toMatch(/Dos ofertas/)
    expect(two.ops).toEqual([
      { op: 'adjustCounter', counter: 'credits', amount: -1 },
      {
        op: 'addJob',
        job: expect.objectContaining({
          patronId: 'p1',
          patronType: 'Corporation',
          benefits: 'Connections',
          rolled: ['patron', 'benefits'],
        }),
      },
      { op: 'addJob', job: expect.objectContaining({ patronType: UNDETERMINED }) },
    ])
    expect(runOps(s, two.ops!).lines).toEqual([
      'Créditos: 10 → 9',
      'Oferta de un contacto: Corporation',
      'Oferta nueva',
    ])

    // Sin contactos locales: las dos son de Patrones nuevos.
    const none = run('find-patron', sheet({ currentWorldId: 'w' }), 6).outcome!
    expect(none.ops!.map((o) => (o as { job: { patronId?: string } }).job.patronId)).toEqual([
      undefined,
      undefined,
    ])
  })

  it('rivals-attack: ejemplo de p.86 (2 Rivales, Señuelo +1, un 4 → 5: no os encuentran)', () => {
    const s = sheet({
      rivals: [
        { id: 'r1', name: '', enemyType: 'Gangers', worldId: '', tracked: false },
        { id: 'r2', name: '', enemyType: 'Punks', worldId: '', tracked: false },
      ],
    })
    const tasks: Record<string, TaskId> = { a: 'decoy' }
    expect(run('rivals-attack', s, 4, {}, { tasks })).toMatchObject({ total: 5, outcome: { success: true } })
    expect(run('rivals-attack', s, 1, {}, { tasks }).outcome!.success).toBe(false)
  })

  it('seize-initiative: mejor Savvy, superados, Hired Muscle; un Feral ignora penalizaciones; Hardcore −2', () => {
    const s = sheet({
      crew: [character('a', 'Nada', { stats: { ...sheet().crew[0]!.stats, savvy: 2 } }), character('b', 'B')],
    })
    const r = run('seize-initiative', s, 7, { outnumbered: true, 'hired-muscle': true })
    expect(r.total).toBe(9)
    expect(formatCheckLine(check('seize-initiative'), r, roll(7))).toBe(
      'Seize the Initiative [7 + 2 mejor Savvy (Nada) + 1 superados en número − 1 Hired Muscle = 9 (≥ 10)]: ✗ No tomáis la iniciativa',
    )
    const feral = sheet({ crew: [...s.crew, character('f', 'F', { species: 'Feral' })] })
    expect(run('seize-initiative', feral, 7, { outnumbered: true, 'hired-muscle': true }).total).toBe(10)
    const hard = sheet({ ...feral, settings: { ...feral.settings, difficulty: 'hardcore' } })
    expect(run('seize-initiative', hard, 7, { outnumbered: true }).total).toBe(8)
    // El jugador puede desactivar un modificador situacional.
    expect(
      runCheck(
        check('seize-initiative'),
        ctx(s, { outnumbered: true }, { disabled: new Set(['outnumbered']) }),
        roll(7),
      ).total,
    ).toBe(9)
  })

  it('ship-debt: +1, +2 desde 31, y con 75 o más tirada de embargo (p.76)', () => {
    const debt = (d: number) => sheet({ ship: { ...sheet().ship!, debt: d } })
    expect(run('ship-debt', debt(30)).outcome!.label).toBe('Deuda 30 → 31')
    expect(run('ship-debt', debt(31)).outcome!.label).toBe('Deuda 31 → 33')
    expect(run('ship-debt', debt(40), undefined, { payment: 10 }).outcome!.ops).toEqual([
      { op: 'adjustCounter', counter: 'credits', amount: -10 },
      { op: 'adjustShip', field: 'debt', amount: -10 },
      { op: 'adjustShip', field: 'debt', amount: 1 },
    ])
    expect(run('ship-debt', debt(74)).missing).toEqual([])
    expect(run('ship-debt', debt(74)).outcome).toBeUndefined() // falta la tirada
    expect(run('ship-debt', debt(74), 6).outcome).toMatchObject({
      success: false,
      label: 'La nave ha sido embargada',
    })
    expect(run('ship-debt', debt(74), 7).outcome!.success).toBe(true)
  })

  it('repair: 1D6 + Savvy + Engineer ≥ 6; un 1 natural destruye el objeto', () => {
    const eng = character('e', 'Eng', { species: 'Engineer', stats: { ...sheet().crew[0]!.stats, savvy: 1 } })
    const s = sheet({ crew: [eng], stash: [item('x', 'Blade', { damaged: true })] })
    const ok = run('repair', s, 4, { character: 'e', item: 'x' })
    expect(ok.total).toBe(6)
    expect(ok.outcome!.ops).toEqual([{ op: 'updateItem', itemId: 'x', patch: { damaged: false } }])
    expect(run('repair', s, 1, { character: 'e', item: 'x', spend: 5 }).outcome!.ops).toContainEqual({
      op: 'removeItem',
      itemId: 'x',
    })
    expect(run('repair', s, 4, {}).missing).toEqual(['Elige quién repara', 'Elige el objeto dañado'])
  })

  it('rumors-to-quest: 1D6 ≤ Rumors abre una Quest', () => {
    const s = sheet({ rumors: 3 })
    const r = run('rumors-to-quest', s, 3)
    expect(r.outcome!.success).toBe(true)
    const after = runOps(s, r.outcome!.ops!).next
    expect(after).toMatchObject({ rumors: 0, quest: { active: true, questRumors: 0 } })
    expect(run('rumors-to-quest', s, 4).outcome!.success).toBe(false)
  })

  it('get-paid: Danger Pay del trabajo de esta batalla, «roll twice» y final de Quest', () => {
    const s = sheet({
      jobs: [
        offer('old', { status: 'done', resolvedTurn: 1, dangerPay: 1 }),
        offer('j', { status: 'accepted', dangerPay: 3, payRollTwice: true }),
      ],
    })
    const flags = { 'patron-job': true, 'battle-won': true }
    const def = check('get-paid')
    const opts = resolveOptions(def, ctx(s, {}, { flags })).options
    expect(opts).toMatchObject({ 'danger-pay': 3, 'roll-twice': true })
    expect(def.dice!(ctx(s, opts, { flags }))).toEqual({ dice: 2, sides: 6, keep: 'highest' })
    // Con final de Quest: siguen siendo 2 dados (no 3) y el +1 de la Quest.
    const finale = { ...opts, finale: true }
    expect(def.dice!(ctx(s, finale, { flags }))).toEqual({ dice: 2, sides: 6, keep: 'highest' })
    expect(run('get-paid', s, 5, finale, { flags }).total).toBe(5 + 1 + 3)
    // Sin flag de Patrón, nada del trabajo.
    expect(resolveOptions(def, ctx(s, {})).options).toMatchObject({ 'danger-pay': 0, 'roll-twice': false })
  })

  it('get-paid: Demanding sin Danger Pay al fallar; Benefits solo con éxito', () => {
    const job = offer('j', {
      status: 'failed',
      attempted: true,
      resolvedTurn: 3,
      conditions: 'Demanding',
      benefits: 'Connections',
    })
    const flags = { 'patron-job': true }
    const failed = run('get-paid', sheet({ jobs: [job] }), 4, {}, { flags })
    expect(failed.total).toBe(4)
    expect(failed.outcome!.notes).toEqual([
      'Corporation es Demanding: sin Danger Pay al fallar.',
      'Benefit: Connections — no se cobra (solo con éxito).',
    ])
    // Sin Demanding, al fallar se cobra porque se intentó.
    const plain = run('get-paid', sheet({ jobs: [{ ...job, conditions: undefined }] }), 4, {}, { flags })
    expect(plain.total).toBe(6)
    expect(plain.outcome!.notes![0]).toMatch(/se intentó/)
    // Cumplido: Danger Pay y Benefit.
    const done = run('get-paid', sheet({ jobs: [{ ...job, status: 'done' }] }), 4, {}, { flags })
    expect(done.total).toBe(6)
    expect(done.outcome!.notes).toEqual(['Benefit: Connections — se cobra (aplícalo a mano).'])
  })

  it('get-paid: objetivo cumplido convierte 1-2 en 3 (no contra un Rival); Easy +1; Danger Pay', () => {
    expect(run('get-paid', sheet(), 1, { won: true }).outcome!.ops).toEqual([
      { op: 'adjustCounter', counter: 'credits', amount: 3 },
    ])
    expect(run('get-paid', sheet(), 1, { won: true, rival: true }).outcome!.label).toBe('+1 crédito')
    const easy = sheet({ settings: { ...sheet().settings, difficulty: 'easy' } })
    expect(run('get-paid', easy, 4, { 'danger-pay': 2 }).total).toBe(7)
    expect(run('get-paid', sheet(), undefined, { invasion: true }).outcome!.label).toBe(
      'Invasion Battle: no hay paga',
    )
    expect(check('get-paid').dice!(ctx(sheet(), { finale: true }))).toEqual({
      dice: 2,
      sides: 6,
      keep: 'highest',
    })
  })

  it('quest-progress: 1D6 + Quest Rumors − 2 si no ganas', () => {
    const s = sheet({ quest: { active: true, questRumors: 2, finaleNext: false, offWorld: false } })
    expect(run('quest-progress', s, 2, { won: true }).outcome!.label).toMatch(/\+1 Quest Rumor/)
    expect(run('quest-progress', s, 5, { won: true }).outcome!.label).toMatch(/final/)
    expect(run('quest-progress', s, 2).total).toBe(2)
  })

  it('invasion: 9+ invade el mundo actual y lo sigue en la Galactic War', () => {
    const world = { id: 'w', name: 'Nova', traits: [], licence: 'none' as const, invaded: false }
    const s = sheet({ worlds: [world], currentWorldId: 'w' })
    const r = run('invasion', s, 9, { held: true, evidence: true })
    expect(r.total).toBe(9)
    expect(runOps(s, r.outcome!.ops!).next).toMatchObject({
      worlds: [{ invaded: true }],
      invadedWorlds: [{ worldId: 'w' }],
    })
  })

  it('galactic-war: suma el bonus; 8-9 lo sube, 10+ libera el planeta', () => {
    const s = sheet({
      worlds: [{ id: 'w', name: 'Nova', traits: [], licence: 'none', invaded: true }],
      invadedWorlds: [{ worldId: 'w', warBonus: 1 }],
    })
    expect(run('galactic-war', s, 7).outcome!.ops).toEqual([{ op: 'setInvaded', worldId: 'w', warBonus: 2 }])
    expect(runOps(s, run('galactic-war', s, 9).outcome!.ops!).next).toMatchObject({
      invadedWorlds: [],
      worlds: [{ invaded: false }],
    })
    expect(run('galactic-war', s, 3).outcome!.label).toMatch(/Lost to Unity/)
  })

  it('enemy-numbers: dado según tamaño; Easy quita uno con 5+; especialistas y Lugarteniente', () => {
    expect(enemyNumbersDice(6)).toEqual({ dice: 2, sides: 6, keep: 'highest' })
    expect(enemyNumbersDice(5)).toBe('D6')
    expect(enemyNumbersDice(4)).toEqual({ dice: 2, sides: 6, keep: 'lowest' })
    expect(run('enemy-numbers', sheet(), 5, { numbers: 2 }).outcome!.label).toBe(
      '7 enemigos · 2 Especialistas · un Lugarteniente (Blade y +1 Combat Skill)',
    )
    const easy = sheet({ settings: { ...sheet().settings, difficulty: 'easy' } })
    expect(run('enemy-numbers', easy, 5).outcome!.label).toBe(
      '4 enemigos · 1 Especialista · un Lugarteniente (Blade y +1 Combat Skill)',
    )
  })

  it('starting-story-points: 1D6+1, Hardcore −1, Insanity sin puntos', () => {
    expect(check('starting-story-points').dice!(ctx(sheet(), {}))).toBe('D6')
    const hard = sheet({ settings: { ...sheet().settings, difficulty: 'hardcore' } })
    // 1D6 (5) + 1 base − 1 Hardcore = 5
    expect(run('starting-story-points', hard, 5).outcome!.ops).toEqual([
      { op: 'setCounter', counter: 'storyPoints', value: 5 },
    ])
    const ins = sheet({ settings: { ...sheet().settings, difficulty: 'insanity' } })
    expect(run('starting-story-points', ins).outcome!.label).toMatch(/Insanity/)
  })

  it('forge-licence: 1D6 + Savvy ≥ 6; un 1 natural añade un Rival', () => {
    const world = { id: 'w', name: 'Nova', traits: [], licence: 'required' as const, invaded: false }
    const s = sheet({
      worlds: [world],
      currentWorldId: 'w',
      stash: [item('f', 'Fake ID', { kind: 'gadget' })],
    })
    expect(run('forge-licence', s, 5, { character: 'a' }).outcome!.success).toBe(true)
    expect(run('forge-licence', s, 1, { character: 'a' }).outcome!.ops).toContainEqual(
      expect.objectContaining({ op: 'addRival' }),
    )
  })

  it('recruit: automático con menos de 6; con 6, 1D6 + reclutadores ≥ 6', () => {
    expect(run('recruit', sheet(), undefined, { recruiters: 2 }).outcome!.label).toBe('2 reclutas')
    const six = sheet({ crew: crew(6) })
    expect(check('recruit').dice!(ctx(six))).toBe('D6')
    expect(run('recruit', six, 5).outcome!.success).toBe(true)
    expect(run('recruit', six, 4).outcome!.success).toBe(false)
  })
})

describe('experiencia y mejoras (p.123-124)', () => {
  const base = {
    casualty: false,
    won: false,
    firstCasualty: false,
    killedUnique: false,
    easy: false,
    questFinale: false,
    fledEarly: false,
  }
  it('tabla de XP de la batalla', () => {
    const c = character('a', 'A')
    expect(battleXp(c, { ...base, casualty: true }).xp).toBe(1)
    expect(battleXp(c, base).xp).toBe(2)
    expect(
      battleXp(c, {
        ...base,
        won: true,
        firstCasualty: true,
        killedUnique: true,
        easy: true,
        questFinale: true,
      }).xp,
    ).toBe(7)
    expect(battleXp(c, { ...base, won: true, fledEarly: true }).xp).toBe(0)
    expect(battleXp(character('b', 'B', { type: 'bot', species: 'Bot' }), { ...base, won: true }).xp).toBe(0)
  })

  it('mejoras: coste y máximo, Luck humana hasta 3, Engineer Toughness ≤ 4, Bots con créditos una vez', () => {
    const rows = getTable('ability-increase')!.rows
    const human = character('h', 'H', {
      xp: 10,
      stats: { reactions: 1, speed: 4, combat: 0, toughness: 3, savvy: 0, luck: 1 },
    })
    const opts = upgradeOptions(human, rows, sheet())
    expect(opts.find((o) => o.stat === 'luck')).toMatchObject({ cost: 10, max: 3, allowed: true })
    expect(opts.find((o) => o.stat === 'reactions')).toMatchObject({ cost: 7, max: 6, payWith: 'xp' })
    const alien = character('k', 'K', {
      type: 'primary-alien',
      species: "K'Erin",
      xp: 10,
      stats: { ...human.stats, luck: 1 },
    })
    expect(upgradeOptions(alien, rows, sheet()).find((o) => o.stat === 'luck')).toMatchObject({
      max: 1,
      allowed: false,
    })
    const eng = character('e', 'E', {
      species: 'Engineer',
      type: 'primary-alien',
      xp: 20,
      stats: { ...human.stats, toughness: 4 },
    })
    expect(upgradeOptions(eng, rows, sheet()).find((o) => o.stat === 'toughness')).toMatchObject({
      max: 4,
      allowed: false,
    })
    const bot = character('b', 'B', { type: 'bot', species: 'Bot', botUpgrades: ['speed'] })
    const botOpts = upgradeOptions(bot, rows, sheet({ credits: 6 }))
    expect(botOpts.find((o) => o.stat === 'speed')).toMatchObject({
      allowed: false,
      reason: expect.stringMatching(/una sola vez/),
    })
    expect(botOpts.find((o) => o.stat === 'toughness')).toMatchObject({
      payWith: 'credits',
      cost: 6,
      allowed: true,
    })
    // Comprar: +1, paga y cuenta la mejora.
    const s = sheet({ crew: [human] })
    const next = runOps(
      s,
      upgradeOps(
        human,
        opts.find((o) => o.stat === 'reactions')!,
      ),
    ).next
    expect(next.crew[0]).toMatchObject({ xp: 3, upgradesBought: 1, stats: { reactions: 2 } })
  })

  it('Advanced Training: un curso por tripulante, pagado con XP y créditos', () => {
    const rows = getTable('advanced-training')!.rows
    const c = character('a', 'A', { xp: 8 })
    const s = sheet({ crew: [c], credits: 12 })
    const pilot = courseOptions(c, rows, s).find((o) => o.name === 'Pilot Training')!
    expect(pilot).toMatchObject({ cost: 20, allowed: true })
    const next = runOps(s, courseOps(c, pilot, 8)).next
    expect(next).toMatchObject({ credits: 0, crew: [{ xp: 0, training: ['Pilot Training'] }] })
    expect(courseOptions(next.crew[0]!, rows, next)[0]!.allowed).toBe(false)
  })
})

describe('automatismos', () => {
  it('flags deducidos de la hoja (F2.12)', () => {
    const s = sheet({
      rivals: [{ id: 'r', name: '', enemyType: 'Gangers', worldId: '', tracked: false }],
      crew: [character('a', 'A', { sickBayTurns: 1, status: 'sick-bay' })],
      stash: [item('x', 'Blade', { damaged: true })],
    })
    expect(stateFlags(s)).toMatchObject({
      'has-rivals': true,
      'ship-debt': true,
      'hull-damaged': false,
      'sick-bay': true,
      'damaged-items': true,
      'quest-active': false,
    })
  })

  it('plazo de una oferta', () => {
    expect(jobDeadline({ deadlineTurn: 3 }, 4)).toEqual({
      late: true,
      label: 'Caducado (era hasta el turno 3)',
    })
    expect(jobDeadline({ deadlineTurn: 4 }, 4)).toEqual({ late: false, label: 'Vence este turno' })
    expect(jobDeadline({ deadlineTurn: 6 }, 4).label).toBe('Hasta el turno 6 (este y 2 más)')
    expect(jobDeadline({ rolled: ['timeFrame'] }, 4).label).toBe('Sin plazo')
    expect(jobDeadline({}, 4).label).toBe('Plazo sin tirar')
  })

  it('un Find a Patron con éxito abre las ofertas de trabajo aunque aún no haya trabajo', () => {
    expect(stateFlags(sheet())['job-offer']).toBe(false)
    expect(stateFlags(sheet(), { patronFound: true })['job-offer']).toBe(true)
    expect(stateFlags(sheet({ jobs: [offer('j')] }))['job-offer']).toBe(true)
    // Una oferta de otro turno ya decidida no abre los pasos; una caducada, tampoco.
    expect(
      stateFlags(sheet({ jobs: [offer('j', { status: 'rejected', offeredTurn: 1 })] }))['job-offer'],
    ).toBe(false)
    expect(stateFlags(sheet({ jobs: [offer('j', { status: 'expired' })] }))['job-offer']).toBe(false)
  })

  it('inicio del Mundo: mantenimiento, deuda y Sick Bay en una confirmación (F2.13)', () => {
    const s = sheet({ crew: [...crew(5), character('s', 'Simon', { sickBayTurns: 2, status: 'sick-bay' })] })
    const plan = worldStartPlan(s, () => 'x')
    expect(plan.lines).toEqual([
      'Mantenimiento: 5 tripulantes → 1 crédito',
      'Deuda: 22 → 23 (sin pagos; si quieres pagar, usa el paso «Deuda de la nave»)',
      'Simon: Sick Bay 2 → 1',
    ])
    expect(plan.steps).toEqual(['world.upkeep.pay', 'world.upkeep.debt', 'world.upkeep.sick-bay'])
    expect(runOps(s, plan.ops).next).toMatchObject({ credits: 9, ship: { debt: 23 } })
    const high = worldStartPlan(sheet({ ship: { ...sheet().ship!, debt: 74 } }), () => 'x')
    expect(high.steps).not.toContain('world.upkeep.debt')
    expect(high.notes.at(-1)).toMatch(/embargo/)
  })

  it('avisos preventivos (F2.17)', () => {
    const s = sheet({
      ship: { ...sheet().ship!, hullDamage: 3, debt: 72 },
      jobs: [
        { ...offer('j1', { status: 'accepted', deadlineTurn: 3 }) },
        { ...offer('j2', { status: 'offered', deadlineTurn: 3, patronType: 'Local Government' }) },
      ],
    })
    const w = warnings(s, { traveling: true })
    expect(w[0]).toMatch(/casco dañado/)
    expect(w[1]).toMatch(/Deuda de 72/)
    // Solo los trabajos aceptados que vencen este turno.
    expect(w[2]).toBe('El trabajo de Corporation vence este turno: si no lo juegas, cuenta como fracaso.')
    expect(w.filter((x) => x.includes('vence'))).toHaveLength(1)
    expect(w).toContain('Twitch no lleva ningún arma utilizable.')
    expect(w).not.toContain('Simon no lleva ningún arma utilizable.')
  })

  it('progreso de victoria (F2.18)', () => {
    const s = sheet({ turn: 13, settings: { ...sheet().settings, victory: 'Play 20 campaign turns' } })
    expect(victoryProgress(s)).toMatchObject({ value: 12, done: false, condition: { target: 20 } })
    const w = sheet({
      settings: { ...sheet().settings, victory: 'Win 20 tabletop battles' },
      victoryProgress: { battlesWon: 20 },
    })
    expect(victoryProgress(w)?.done).toBe(true)
    expect(victoryProgress(sheet())).toBeUndefined()
  })
})
