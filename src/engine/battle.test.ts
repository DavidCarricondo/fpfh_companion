import { describe, expect, it } from 'vitest'
import {
  actorsOf,
  applyBattleAction,
  automaticEnd,
  BattleError,
  feralWarning,
  newBattle,
  pendingIn,
  type Battle,
  type BattleAction,
  type Combatant,
  type EnemyType,
} from './battle'
import {
  bailCount,
  effectivePanic,
  endOfRoundReminders,
  moraleCheck,
  moraleEligible,
  startOfRoundReminders,
} from './morale'
import { casualtyChance, chanceAtLeast, hitTarget, neededFace } from './combatCalc'
import { defaultResult, injuryTableFor, resultFlags, summarize, xpInputFor } from './battleSummary'

export const enemyType = (over: Partial<EnemyType> = {}): EnemyType => ({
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
  ...over,
})

const fig = (id: string, side: 'crew' | 'enemy', over: Partial<Combatant> = {}): Combatant => ({
  id,
  side,
  name: id,
  profile: { speed: 4, combat: 0, toughness: 3, weapons: [], ...(side === 'crew' ? { reactions: 1 } : {}) },
  stuns: 0,
  status: 'active',
  activated: false,
  ...over,
})

function battle(over: Partial<Battle> = {}): Battle {
  return {
    ...newBattle({
      id: 'b',
      campaignId: 'c',
      turn: 3,
      createdAt: '2026-11-30T00:00:00Z',
      kind: 'opportunity',
    }),
    enemy: enemyType(),
    crew: [
      fig('ana', 'crew'),
      fig('bo', 'crew', { profile: { speed: 4, combat: 0, toughness: 3, weapons: [], reactions: 2 } }),
    ],
    enemies: [
      fig('e1', 'enemy'),
      fig('e2', 'enemy'),
      fig('lt', 'enemy', { role: 'lieutenant', fearless: true }),
    ],
    ...over,
  }
}

/** Aplica una lista de acciones y devuelve el estado final. */
function run(b: Battle, ...actions: BattleAction[]): Battle {
  return actions.reduce((acc, a) => applyBattleAction(acc, a).next, b)
}

describe('ronda de batalla', () => {
  it('empezar exige tripulación y enemigos, y abre la ronda 1 en Reacción', () => {
    expect(() => applyBattleAction(battle({ crew: [] }), { type: 'startRounds' })).toThrow(BattleError)
    const b = run(battle(), { type: 'startRounds' })
    expect(b).toMatchObject({ stage: 'rounds', round: 1, phase: 'reaction' })
  })

  it('con la iniciativa tomada, la batalla abre con la fase de Iniciativa antes de la ronda 1', () => {
    let b = run(battle(), { type: 'initiative', seized: true }, { type: 'startRounds' })
    expect(b).toMatchObject({ stage: 'rounds', round: 1, phase: 'initiative' })
    expect(actorsOf(b, 'initiative').map((c) => c.id)).toEqual(['ana', 'bo'])
    b = run(b, { type: 'initiativeActed', id: 'ana', acted: true }, { type: 'nextPhase' })
    expect(b).toMatchObject({ round: 1, phase: 'reaction', initiative: { seized: true, acted: ['ana'] } })
    // La Iniciativa no vuelve en las rondas siguientes.
    b = run(b, ...Array.from({ length: 5 }, () => ({ type: 'nextPhase' }) as const))
    expect(b).toMatchObject({ round: 2, phase: 'reaction' })
    expect(run(battle(), { type: 'initiative', seized: false }, { type: 'startRounds' }).phase).toBe(
      'reaction',
    )
  })

  it('la Reacción clasifica en rápida o lenta comparando con Reactions (p.112)', () => {
    const b = run(
      battle(),
      { type: 'startRounds' },
      { type: 'reaction', id: 'ana', die: 2 },
      { type: 'reaction', id: 'bo', die: 2 },
    )
    expect(b.crew.map((c) => c.acts)).toEqual(['slow', 'quick'])
    expect(() => applyBattleAction(b, { type: 'reaction', id: 'ana', die: 7 })).toThrow('1 a 6')
  })

  it('quien queda sin dado actúa en la fase lenta; las fases avanzan en orden', () => {
    let b = run(
      battle(),
      { type: 'startRounds' },
      { type: 'reaction', id: 'bo', die: 1 },
      { type: 'nextPhase' },
    )
    expect(b.phase).toBe('quick')
    expect(b.crew.find((c) => c.id === 'ana')!.acts).toBe('slow')
    expect(actorsOf(b, 'quick').map((c) => c.id)).toEqual(['bo'])
    b = run(b, { type: 'nextPhase' }, { type: 'nextPhase' }, { type: 'nextPhase' })
    expect(b.phase).toBe('end')
    b = run(b, { type: 'nextPhase' })
    expect(b).toMatchObject({ round: 2, phase: 'reaction' })
    expect(b.crew.every((c) => !c.acts && !c.activated && c.reactionDie === undefined)).toBe(true)
  })

  it('regla del Feral: un único 1 debe ir a un Feral', () => {
    const crew = [fig('f', 'crew', { feral: true, reactionDie: 4 }), fig('h', 'crew', { reactionDie: 1 })]
    expect(feralWarning(crew)).toMatch(/Feral/)
    expect(
      feralWarning([
        { ...crew[0]!, reactionDie: 1 },
        { ...crew[1]!, reactionDie: 4 },
      ]),
    ).toBeUndefined()
    // Dos unos: no aplica.
    expect(feralWarning([{ ...crew[0]!, reactionDie: 1 }, crew[1]!])).toBeUndefined()
  })

  it('activar retira un aturdimiento y no deja activar dos veces (p.40)', () => {
    let b = run(battle(), { type: 'startRounds' }, { type: 'stun', id: 'e1', amount: 1 })
    b = run(b, { type: 'activate', id: 'e1' })
    expect(b.enemies[0]).toMatchObject({ activated: true, stuns: 0 })
    expect(() => applyBattleAction(b, { type: 'activate', id: 'e1' })).toThrow('ya ha actuado')
    expect(pendingIn(b, 'enemy').map((c) => c.id)).toEqual(['e2', 'lt'])
  })

  it('tres aturdimientos a la vez = fuera de combate y cuenta para la moral', () => {
    const b = run(
      battle(),
      { type: 'startRounds' },
      { type: 'stun', id: 'e1', amount: 1 },
      { type: 'stun', id: 'e1', amount: 1 },
      { type: 'stun', id: 'e1', amount: 1 },
    )
    expect(b.enemies[0]).toMatchObject({ status: 'knocked-out', outRound: 1 })
    expect(b.casualtiesThisRound).toBe(1)
  })

  it('bajas: la primera anota quién la causó; huir no genera dados de moral', () => {
    let b = run(battle(), { type: 'startRounds' }, { type: 'casualty', id: 'e1', by: 'bo' })
    b = run(b, { type: 'casualty', id: 'e2', by: 'ana' })
    expect(b.firstBloodBy).toBe('bo')
    expect(b.casualtiesThisRound).toBe(2)
    b = run(b, { type: 'nextPhase' }, { type: 'nextPhase' }, { type: 'nextPhase' }, { type: 'nextPhase' })
    b = run(b, { type: 'morale', dice: [1, 5], bail: [] })
    expect(b.casualtiesThisRound).toBe(2)
  })

  it('corregir una baja la devuelve a la mesa y descuenta la moral', () => {
    let b = run(
      battle(),
      { type: 'startRounds' },
      { type: 'casualty', id: 'e1', by: 'bo' },
      { type: 'restore', id: 'e1' },
    )
    expect(b.enemies[0]!.status).toBe('active')
    expect(b.casualtiesThisRound).toBe(0)
    expect(b.firstBloodBy).toBeUndefined()
    b = run(b, { type: 'casualty', id: 'e2' })
    expect(b.firstBloodBy).toBeUndefined()
  })

  it('durante 6 rondas no pierde la cuenta de activaciones ni bajas por ronda', () => {
    let b = run(battle({ enemies: Array.from({ length: 7 }, (_, i) => fig(`e${i}`, 'enemy')) }), {
      type: 'startRounds',
    })
    for (let round = 1; round <= 6; round++) {
      expect(b.round).toBe(round)
      b = run(
        b,
        { type: 'reaction', id: 'ana', die: 1 },
        { type: 'reaction', id: 'bo', die: 6 },
        { type: 'nextPhase' },
      )
      b = run(b, { type: 'activate', id: 'ana' }, { type: 'nextPhase' })
      for (const e of pendingIn(b, 'enemy')) b = run(b, { type: 'activate', id: e.id })
      expect(pendingIn(b, 'enemy')).toHaveLength(0)
      b = run(b, { type: 'nextPhase' })
      // Una baja por ronda.
      b = run(b, { type: 'activate', id: 'bo' }, { type: 'casualty', id: `e${round - 1}`, by: 'bo' })
      b = run(b, { type: 'nextPhase' })
      expect(b.casualtiesThisRound).toBe(1)
      b = run(b, { type: 'morale', dice: [6], bail: [] }, { type: 'nextPhase' })
    }
    expect(b.round).toBe(7)
    expect(b.enemies.filter((e) => e.status === 'casualty').map((e) => e.outRound)).toEqual([
      1, 2, 3, 4, 5, 6,
    ])
  })

  it("Stars of the Story: una sola vez; It's time to go! termina la batalla", () => {
    const out = applyBattleAction(run(battle(), { type: 'startRounds' }), { type: 'star', star: 'timeToGo' })
    expect(out.next.ended).toBe('time-to-go')
    expect(out.ops).toEqual([{ op: 'setStar', star: 'timeToGo', used: true }])
    expect(() => applyBattleAction(out.next, { type: 'star', star: 'timeToGo' })).toThrow('ya se ha usado')
  })

  it('final automático: todos los enemigos fuera, o toda la tripulación fuera', () => {
    const b = run(battle(), { type: 'startRounds' })
    expect(automaticEnd(b)).toBeUndefined()
    const cleared = run(
      b,
      { type: 'casualty', id: 'e1' },
      { type: 'casualty', id: 'e2' },
      { type: 'casualty', id: 'lt' },
    )
    expect(automaticEnd(cleared)).toBe('enemy-cleared')
    const gone = run(b, { type: 'leaveTable', id: 'ana' }, { type: 'leaveTable', id: 'bo' })
    expect(automaticEnd(gone)).toBe('crew-left')
    const down = run(b, { type: 'leaveTable', id: 'ana' }, { type: 'casualty', id: 'bo' })
    expect(automaticEnd(down)).toBe('crew-out')
  })
})

describe('moral (p.114)', () => {
  const atEnd = (b: Battle) => ({ ...b, stage: 'rounds' as const, round: 1, phase: 'end' as const })

  it('0 bajas: no hay chequeo', () => {
    const m = moraleCheck(atEnd(battle()))
    expect(m.dice).toBe(0)
    expect(m.notes.join()).toMatch(/Sin bajas/)
  })

  it('1 baja: un dado; dentro del rango de Panic huye una figura', () => {
    const b = atEnd(battle({ casualtiesThisRound: 1 }))
    const m = moraleCheck(b)
    expect(m).toMatchObject({ dice: 1, panic: [1, 2] })
    expect(bailCount([2], m.panic)).toBe(1)
    expect(bailCount([3], m.panic)).toBe(0)
  })

  it('3 bajas: tres dados; cada uno en el rango hace huir a una figura', () => {
    const m = moraleCheck(atEnd(battle({ casualtiesThisRound: 3 })))
    expect(m.dice).toBe(3)
    expect(bailCount([1, 2, 3], m.panic)).toBe(2)
    expect(bailCount([1, 1, 1], [1, 3])).toBe(3)
  })

  it('Panic 0, Fearless, Stubborn y Enemy Boss', () => {
    expect(
      moraleCheck(atEnd(battle({ casualtiesThisRound: 2, enemy: enemyType({ panic: [0, 0] }) }))).dice,
    ).toBe(0)
    expect(
      moraleCheck(atEnd(battle({ casualtiesThisRound: 2, enemy: enemyType({ fearless: true }) }))).dice,
    ).toBe(0)
    const stubborn = atEnd(battle({ casualtiesThisRound: 2, enemy: enemyType({ stubborn: true }) }))
    expect(moraleCheck(stubborn).dice).toBe(1)
    expect(moraleCheck({ ...stubborn, stubbornUsed: true }).dice).toBe(2)
    // Boss vivo: Panic 1-2 → 1; abatido: un dado más.
    const boss = fig('boss', 'enemy', { role: 'unique', fearless: true, boss: true })
    expect(effectivePanic(battle({ enemies: [boss] }))).toEqual([1, 1])
    expect(moraleCheck(atEnd(battle({ casualtiesThisRound: 1, extraMoraleDice: 1 }))).dice).toBe(2)
    // Panic 1 con un ajuste de −1: nadie huye.
    expect(effectivePanic(battle({ enemy: enemyType({ panic: [1, 1] }), panicMod: -1 }))).toBeUndefined()
  })

  it('los Fearless no reciben dados de moral, salvo Lugartenientes con Cowardly', () => {
    expect(moraleEligible(battle()).map((e) => e.id)).toEqual(['e1', 'e2'])
    const cowardly = battle({
      enemy: enemyType({ rules: 'Cowardly: Lieutenants are affected by Morale dice.' }),
    })
    expect(moraleEligible(cowardly).map((e) => e.id)).toEqual(['e1', 'e2', 'lt'])
  })

  it('aplicar la moral retira a los elegidos y gasta Stubborn', () => {
    const b = run(
      {
        ...battle({ enemy: enemyType({ stubborn: true }) }),
        stage: 'rounds',
        round: 1,
        phase: 'end',
        casualtiesThisRound: 1,
      },
      { type: 'morale', dice: [1], bail: ['e1'] },
    )
    expect(b.enemies[0]).toMatchObject({ status: 'bailed' })
    expect(b.stubbornUsed).toBe(true)
  })
})

describe('recordatorios (F3.11)', () => {
  it('visibilidad, Caught off guard, Brief engagement, Delayed, Battle Events y retirada', () => {
    const b = battle({ stage: 'rounds', round: 1, deployment: 'Poor visibility' })
    expect(startOfRoundReminders(b).map((r) => r.id)).toEqual(['visibility'])
    expect(startOfRoundReminders({ ...b, deployment: 'Caught off guard' }).map((r) => r.id)).toEqual([
      'caught-off-guard',
    ])
    expect(
      endOfRoundReminders({ ...b, deployment: 'Brief engagement' }, { battleEvents: false })[0]!.id,
    ).toBe('brief-engagement')
    const r2 = { ...b, round: 2, crew: [fig('x', 'crew', { waiting: true })] }
    expect(endOfRoundReminders(r2, { battleEvents: true }).map((r) => r.id)).toEqual([
      'delayed',
      'battle-event',
    ])
    expect(endOfRoundReminders({ ...r2, round: 3 }, { battleEvents: true }).map((r) => r.id)).toEqual([
      'delayed',
    ])
    const won = endOfRoundReminders({ ...b, objectiveDone: true }, { battleEvents: false })
    expect(won[0]).toMatchObject({ id: 'withdrawal', dice: 'D6' })
    const rampage = { ...b, objectiveDone: true, enemy: enemyType({ ai: 'R' }) }
    expect(endOfRoundReminders(rampage, { battleEvents: false })[0]!.dice).toBeUndefined()
  })
})

describe('calculadora (F3.9)', () => {
  it('umbrales de p.44', () => {
    expect(hitTarget({ distance: 5, range: 24, cover: false })).toBe(3)
    expect(hitTarget({ distance: 5, range: 24, cover: true })).toBe(5)
    expect(hitTarget({ distance: 12, range: 24, cover: false })).toBe(5)
    expect(hitTarget({ distance: 12, range: 24, cover: true })).toBe(6)
    expect(hitTarget({ distance: 30, range: 24, cover: false })).toBeUndefined()
  })
  it('probabilidades', () => {
    expect(chanceAtLeast(5, 1)).toBeCloseTo(3 / 6)
    expect(neededFace(6, -1)).toBeUndefined()
    expect(neededFace(5, 1)).toBe(4)
    // Damage 0 contra Toughness 4: 4, 5 y 6.
    expect(casualtyChance({ damage: 0, toughness: 4 })).toBeCloseTo(3 / 6)
    // Toughness 6, Damage 0: solo el 6 natural.
    expect(casualtyChance({ damage: 0, toughness: 6 })).toBeCloseTo(1 / 6)
    expect(casualtyChance({ damage: 0, toughness: 4, save: 6 })).toBeCloseTo((3 / 6) * (5 / 6))
  })
})

describe('cierre (F3.13–F3.14)', () => {
  const crewDone = [
    fig('ana', 'crew', { status: 'casualty', outRound: 3 }),
    fig('bo', 'crew'),
    fig('cy', 'crew', { status: 'left-table', outRound: 2 }),
    fig('di', 'crew', { status: 'knocked-out', outRound: 4 }),
  ]
  const enemies = [
    fig('e1', 'enemy', { status: 'casualty', killedBy: 'bo' }),
    fig('u', 'enemy', { role: 'unique', status: 'casualty', killedBy: 'bo' }),
    fig('e2', 'enemy', { status: 'bailed' }),
  ]

  it('Fight Off gana solo manteniendo el campo; el resto, con el objetivo', () => {
    const base = battle({ stage: 'rounds', round: 5, ended: 'enemy-cleared' })
    expect(defaultResult({ ...base, objective: 'Fight Off' })).toEqual({ won: true, heldTheField: true })
    expect(defaultResult({ ...base, objective: 'Patrol' })).toEqual({ won: false, heldTheField: true })
    expect(defaultResult({ ...base, objective: 'Patrol', objectiveDone: true, ended: 'crew-left' })).toEqual({
      won: true,
      heldTheField: false,
    })
    expect(defaultResult({ ...base, kind: 'rival' })).toEqual({ won: false, heldTheField: true })
  })

  it('resumen: bajas que tiran herida, fuera de combate, huidos en 1-2, primera baja y Unique', () => {
    const b = battle({
      stage: 'rounds',
      round: 5,
      crew: crewDone,
      enemies,
      firstBloodBy: 'bo',
      notableSight: 'Loot cache',
      sightTaken: true,
      kind: 'quest',
      questFinale: true,
    })
    const s = summarize(b, { won: true, heldTheField: true })
    expect(s.casualties.map((c) => c.id)).toEqual(['ana'])
    expect(s.knockedOut.map((c) => c.id)).toEqual(['di'])
    expect(s.fledEarly.map((c) => c.id)).toEqual(['cy'])
    expect(s.uniquesKilled.map((u) => u.by?.id)).toEqual(['bo'])
    expect(s.sight).toEqual({ text: 'Loot cache', taken: true })
    expect(resultFlags(b, s)).toMatchObject({
      'battle-won': true,
      'held-the-field': true,
      'unique-killed': true,
      'quest-finale': true,
      'quest-battle': true,
      'patron-job': false,
    })
    expect(xpInputFor(b, s, 'bo', { easy: false })).toMatchObject({
      firstCasualty: true,
      killedUnique: true,
      won: true,
      casualty: false,
      questFinale: true,
    })
    expect(xpInputFor(b, s, 'cy', { easy: false })).toMatchObject({ fledEarly: true })
    expect(xpInputFor(b, s, 'di', { easy: false })).toMatchObject({ casualty: true })
  })

  it('tabla de heridas: Bots y Soulless usan la de Bots', () => {
    expect(injuryTableFor({ type: 'human', species: 'Baseline Human' })).toBe('injury')
    expect(injuryTableFor({ type: 'bot', species: 'Bot' })).toBe('bot-injury')
    expect(injuryTableFor({ type: 'primary-alien', species: 'Soulless' })).toBe('bot-injury')
  })
})
