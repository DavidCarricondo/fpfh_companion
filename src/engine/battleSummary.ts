/**
 * Cierre de la batalla (v3, F3.13–F3.14): resumen y lo que pasa a la post-batalla.
 *
 * Fin de batalla y Held the Field p.114-115; objetivos p.89-91 (Fight Off y Defend exigen
 * mantener el campo; contra Rivales e Invasiones no hay condición de victoria, p.91-92);
 * heridas p.121-122 (fuera de combate por aturdimiento no tira); XP p.123. Puro.
 */
import type { Battle, BattleResult, Combatant, EndReason } from './battle'
import { isBot, type Character } from './campaign'
import type { XpInput } from './checks'
import { normalizeItemName } from './reference'

const HOLD_REASONS: ReadonlySet<EndReason> = new Set(['enemy-cleared', 'enemy-withdrew'])

/** Objetivos que solo se ganan manteniendo el campo (p.90-91). */
const HOLD_OBJECTIVES = new Set(['fightoff', 'defend'])

export function noWinCondition(b: Pick<Battle, 'kind'>): boolean {
  return b.kind === 'rival' || b.kind === 'invasion'
}

/** Resultado propuesto al terminar; el jugador puede corregirlo antes de cerrar. */
export function defaultResult(b: Battle): BattleResult {
  const heldTheField = !!b.ended && HOLD_REASONS.has(b.ended)
  if (noWinCondition(b)) return { won: false, heldTheField }
  const objective = normalizeItemName(b.questFinale ? 'Fight Off' : (b.objective ?? ''))
  const won = HOLD_OBJECTIVES.has(objective) ? heldTheField : b.objectiveDone
  return { won, heldTheField }
}

export interface BattleSummary {
  result: BattleResult
  rounds: number
  /** Bajas propias que tiran en la tabla de heridas. */
  casualties: Combatant[]
  /** Fuera de combate por tres aturdimientos: sin tirada de herida (p.122). */
  knockedOut: Combatant[]
  /** Huyeron en las rondas 1-2: sin XP (p.123). */
  fledEarly: Combatant[]
  firstBloodBy?: Combatant
  /** Unique Individuals abatidos (huir no cuenta) y quién los abatió. */
  uniquesKilled: { unique: Combatant; by?: Combatant }[]
  enemyCasualties: number
  enemyBailed: number
  sight?: { text: string; taken: boolean }
}

export function summarize(b: Battle, result: BattleResult = b.result ?? defaultResult(b)): BattleSummary {
  const crew = (id?: string) => (id ? b.crew.find((c) => c.id === id) : undefined)
  const down = (c: Combatant) => c.status === 'casualty' || c.status === 'knocked-out'
  const first = crew(b.firstBloodBy)
  const sight =
    b.notableSight && b.notableSight !== 'Nothing special'
      ? { text: b.notableSight, taken: b.sightTaken }
      : undefined
  return {
    result,
    rounds: b.round,
    casualties: b.crew.filter((c) => c.status === 'casualty'),
    knockedOut: b.crew.filter((c) => c.status === 'knocked-out'),
    fledEarly: b.crew.filter((c) => c.status === 'left-table' && (c.outRound ?? 0) <= 2),
    ...(first ? { firstBloodBy: first } : {}),
    uniquesKilled: b.enemies
      .filter((e) => e.role === 'unique' && down(e))
      .map((e) => {
        const by = crew(e.killedBy)
        return { unique: e, ...(by ? { by } : {}) }
      }),
    enemyCasualties: b.enemies.filter(down).length,
    enemyBailed: b.enemies.filter((e) => e.status === 'bailed').length,
    ...(sight ? { sight } : {}),
  }
}

/** Línea resumen para el diario. */
export function summaryLine(b: Battle, s: BattleSummary): string {
  const parts = [
    s.result.won ? 'Ganada' : noWinCondition(b) ? 'Sin condición de victoria' : 'No ganada',
    s.result.heldTheField ? 'Held the Field' : 'sin mantener el campo',
    `${s.rounds} ${s.rounds === 1 ? 'ronda' : 'rondas'}`,
    `enemigos: ${s.enemyCasualties} bajas, ${s.enemyBailed} huidos`,
  ]
  if (s.casualties.length) parts.push(`bajas propias: ${s.casualties.map((c) => c.name).join(', ')}`)
  if (s.knockedOut.length) parts.push(`fuera de combate: ${s.knockedOut.map((c) => c.name).join(', ')}`)
  if (s.firstBloodBy) parts.push(`primera baja: ${s.firstBloodBy.name}`)
  if (s.uniquesKilled.length)
    parts.push(`Unique abatido: ${s.uniquesKilled.map((u) => u.unique.name).join(', ')}`)
  if (s.sight) parts.push(`${s.sight.text}${s.sight.taken ? ' (recogido)' : ' (sin recoger)'}`)
  return `Batalla: ${b.enemy?.name ?? 'enemigo'} — ${parts.join(' · ')}`
}

/**
 * Flags del turno que rellena la batalla para la post-batalla de v2 (F3.14): resultado, tipo de
 * misión y si el enemigo era Invasion Threat.
 */
export function resultFlags(b: Battle, s: BattleSummary): Record<string, boolean> {
  return {
    'battle-won': s.result.won,
    'held-the-field': s.result.heldTheField,
    'unique-killed': s.uniquesKilled.length > 0,
    'quest-finale': b.questFinale,
    'patron-job': b.kind === 'patron',
    'quest-battle': b.kind === 'quest',
    'rival-battle': b.kind === 'rival',
    'invasion-battle': b.kind === 'invasion',
    'invasion-threat': !!b.enemy?.invasionThreat,
  }
}

/** Tabla de heridas de un tripulante (Bots y Soulless usan la de Bots, p.121). */
export function injuryTableFor(c: Pick<Character, 'type' | 'species'>): 'injury' | 'bot-injury' {
  return isBot(c) || normalizeItemName(c.species) === 'soulless' ? 'bot-injury' : 'injury'
}

/** Entrada de XP (p.123) de un tripulante que fue a la batalla. */
export function xpInputFor(
  b: Battle,
  s: BattleSummary,
  combatantId: string,
  opts: { easy: boolean },
): XpInput | undefined {
  const c = b.crew.find((x) => x.id === combatantId)
  if (!c) return undefined
  return {
    casualty: c.status === 'casualty' || c.status === 'knocked-out',
    won: s.result.won,
    firstCasualty: s.firstBloodBy?.id === c.id,
    killedUnique: s.uniquesKilled.some((u) => u.by?.id === c.id),
    easy: opts.easy,
    questFinale: b.questFinale && s.result.won,
    fledEarly: s.fledEarly.some((f) => f.id === c.id),
  }
}
