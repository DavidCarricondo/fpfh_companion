/**
 * Fase final de la ronda (v3, F3.10–F3.12): moral del enemigo, recordatorios por condición y
 * comprobaciones de fin de batalla. Puro.
 *
 * Moral p.114; Enemy Boss p.105 (tabla de Unique Individuals); Stubborn y Cowardly en las tablas de
 * enemigos; condiciones de despliegue p.88; Battle Events p.116; fin de batalla p.114-115;
 * Invasion p.92.
 */
import { activeOf, type AiCode, type Battle, type Combatant } from './battle'
import type { DiceSpec } from './dice'

/**
 * Rango de Panic efectivo: el del enemigo, reducido por un Enemy Boss vivo (p.105) y por el ajuste
 * manual de la batalla (Veteran Opposition −1…). undefined = nadie huye.
 */
export function effectivePanic(b: Battle): [number, number] | undefined {
  if (!b.enemy) return undefined
  const [lo, base] = b.enemy.panic
  if (base <= 0) return undefined
  const bossAlive = b.enemies.some((e) => e.boss && e.status === 'active')
  const hi = base + b.panicMod - (bossAlive ? 1 : 0)
  return hi >= Math.max(lo, 1) ? [Math.max(lo, 1), hi] : undefined
}

export interface MoraleCheck {
  /** Dados a tirar (uno por figura retirada por combate esta ronda, p.114). */
  dice: number
  panic?: [number, number]
  /** Por qué no se tira o de dónde sale el número. */
  notes: string[]
}

export function moraleCheck(b: Battle): MoraleCheck {
  const notes: string[] = []
  let dice = b.casualtiesThisRound
  if (b.extraMoraleDice) {
    dice += b.extraMoraleDice
    notes.push(`+${b.extraMoraleDice} por el Enemy Boss abatido`)
  }
  if (b.enemy?.stubborn && !b.stubbornUsed && b.casualtiesThisRound > 0) {
    dice -= 1
    notes.push('Stubborn: se ignora la primera baja de la batalla')
  }
  const panic = effectivePanic(b)
  if (b.enemy?.fearless) notes.push('Fearless: nunca les afecta la moral')
  else if (!panic) notes.push('Panic 0: luchan hasta el final')
  if (b.casualtiesThisRound === 0) notes.push('Sin bajas enemigas esta ronda: no hay chequeo')
  const none = b.enemy?.fearless || !panic
  return { dice: none ? 0 : Math.max(0, dice), ...(panic ? { panic } : {}), notes }
}

/** Cuántos dados caen dentro del rango de Panic: cada uno hace huir a una figura (p.114). */
export function bailCount(dice: readonly number[], panic: [number, number] | undefined): number {
  if (!panic) return 0
  return dice.filter((d) => d >= panic[0] && d <= panic[1]).length
}

/**
 * Enemigos a los que se pueden aplicar los dados de moral: los Fearless (Lugartenientes, Unique
 * Individuals) se saltan, salvo con Cowardly, que hace que los Lugartenientes sí cuenten (p.114).
 */
export function moraleEligible(b: Battle): Combatant[] {
  const cowardly = /\bCowardly\b/.test(b.enemy?.rules ?? '')
  return activeOf(b.enemies).filter((e) => {
    if (e.role === 'lieutenant' && cowardly) return true
    return !e.fearless
  })
}

// --- Retirada del enemigo con el objetivo cumplido (p.115) ----------------------------------------

/** Dado de la retirada según la IA principal; undefined = luchan hasta el final (Rampage, Beast). */
export function withdrawalDice(ai: AiCode): DiceSpec | undefined {
  switch (ai) {
    case 'A':
      return 'D6'
    case 'C':
    case 'D':
    case 'T':
      return { dice: 2, sides: 6 }
    default:
      return undefined
  }
}

/** Un 1 natural en cualquiera de los dados: el enemigo se retira y mantienes el campo. */
export const enemyWithdraws = (dice: readonly number[]) => dice.includes(1)

/** Brief engagement: 2D6 ≤ ronda → la batalla termina sin resolverse (p.88). */
export const briefEngagementEnds = (sum: number, round: number) => sum <= round
/** Delayed: 1D6 ≤ ronda → los dos tripulantes retrasados entran por tu borde (p.88). */
export const delayedArrives = (die: number, round: number) => die <= round

// --- Recordatorios (F3.11) --------------------------------------------------------------------------

export type ReminderId =
  | 'visibility'
  | 'caught-off-guard'
  | 'surprise'
  | 'brief-engagement'
  | 'delayed'
  | 'battle-event'
  | 'withdrawal'
  | 'invasion-hold'
  | 'call-it-a-day'
  | 'lost-heart'

export interface Reminder {
  id: ReminderId
  text: string
  page: number
  /** Tirada que pide el recordatorio, si la hay. */
  dice?: DiceSpec
}

export interface ReminderContext {
  battleEvents: boolean
}

/** Recordatorios al inicio de la ronda (fase de Reacción). */
export function startOfRoundReminders(b: Battle): Reminder[] {
  const out: Reminder[] = []
  if (b.deployment === 'Poor visibility')
    out.push({
      id: 'visibility',
      text: 'Poor visibility: vuelve a tirar la visibilidad máxima (1D6+8").',
      page: 88,
      dice: 'D6',
    })
  if (b.round === 1 && b.deployment === 'Caught off guard')
    out.push({
      id: 'caught-off-guard',
      text: 'Caught off guard: en la ronda 1 toda tu tripulación actúa en Acciones lentas.',
      page: 88,
    })
  if (b.round === 1 && b.deployment === 'Surprise encounter')
    out.push({
      id: 'surprise',
      text: 'Surprise encounter: el enemigo no puede actuar en la ronda 1.',
      page: 88,
    })
  return out
}

/** Recordatorios de la Fase final (además de la moral). */
export function endOfRoundReminders(b: Battle, ctx: ReminderContext): Reminder[] {
  const out: Reminder[] = []
  if (b.deployment === 'Brief engagement')
    out.push({
      id: 'brief-engagement',
      text: `Brief engagement: tira 2D6; con ${b.round} o menos la batalla termina sin resolverse.`,
      page: 88,
      dice: { dice: 2, sides: 6 },
    })
  if (b.crew.some((c) => c.waiting && c.status === 'active'))
    out.push({
      id: 'delayed',
      text: `Delayed: tira 1D6; con ${b.round} o menos los tripulantes retrasados entran por tu borde.`,
      page: 88,
      dice: 'D6',
    })
  if (ctx.battleEvents && (b.round === 2 || b.round === 4) && b.kind !== 'invasion')
    out.push({
      id: 'battle-event',
      text: `Battle Event: tira D100 en la tabla de Battle Events (final de la ronda ${b.round}).`,
      page: 116,
    })
  const ai = b.enemy?.ai
  if (b.objectiveDone && ai) {
    const dice = withdrawalDice(ai)
    out.push(
      dice
        ? {
            id: 'withdrawal',
            text: `Objetivo cumplido: tira ${ai === 'A' ? '1D6' : '2D6'}; con un 1 natural el enemigo se retira y mantienes el campo.`,
            page: 115,
            dice,
          }
        : {
            id: 'withdrawal',
            text: 'Objetivo cumplido, pero un enemigo Rampage o Beast lucha hasta que uno de los bandos abandona la mesa.',
            page: 115,
          },
    )
  }
  if (b.kind === 'invasion')
    out.push({
      id: 'invasion-hold',
      text:
        b.round < 6
          ? `Invasión: hay que aguantar 6 rondas (vais por la ${b.round}). Quien salga de la mesa antes de la ronda 6 cuenta como baja.`
          : 'Invasión: ya habéis aguantado 6 rondas; podéis huir o seguir hasta mantener el campo.',
      page: 92,
    })
  if (/Lets just call it a day/i.test(b.enemy?.rules ?? '') && activeOf(b.enemies).length <= 2)
    out.push({
      id: 'call-it-a-day',
      text: 'Lets just call it a day: con 1 o 2 figuras, aceptan terminar al final de la ronda (nadie mantiene el campo).',
      page: 96,
    })
  if (b.events.some((e) => /^Lost heart/i.test(e)))
    out.push({
      id: 'lost-heart',
      text: 'Lost heart: al final de la ronda siguiente al evento, el enemigo abandona el campo.',
      page: 116,
    })
  return out
}
