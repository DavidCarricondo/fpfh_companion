/**
 * Automatismos del turno (spec §9.1 F2.12–F2.18): flags deducidos de la hoja, inicio del Mundo
 * con un solo Confirmar, avisos preventivos y progreso de la condición de victoria. Puro.
 */
import { allItems, currentWorld, jobName, localJobs, rosterOf, type CampaignSheet } from './campaign'
import { debtIncrease, localRivals, upkeepCost } from './checks'
import { startingPatronOffers } from './jobs'
import type { SheetOp } from './sheet'

/** Lo que ya ha pasado en este turno y cuenta para los flags deducidos. */
export interface TurnFacts {
  /** El check de Find a Patron de este turno ha salido bien (aún no hay trabajo en la hoja). */
  patronFound?: boolean
}

/**
 * Flags de los pasos que en v2 se deducen del estado (F2.12) y ya no se preguntan.
 * El resto (viajar, tipo de batalla, resultado…) los sigue marcando el jugador.
 */
export function stateFlags(sheet: CampaignSheet, facts: TurnFacts = {}): Record<string, boolean> {
  const roster = rosterOf(sheet)
  return {
    'has-rivals': localRivals(sheet).length > 0,
    'quest-active': !!sheet.quest?.active,
    'ship-debt': (sheet.ship?.debt ?? 0) > 0,
    'hull-damaged': (sheet.ship?.hullDamage ?? 0) > 0,
    'sick-bay': roster.some((c) => c.sickBayTurns > 0),
    'damaged-items': allItems(sheet).some(({ item }) => item.damaged),
    invaded: !!currentWorld(sheet)?.invaded,
    'tracking-invasions': sheet.invadedWorlds.length > 0,
    // Ofertas abiertas en este mundo, o decididas este turno (los pasos de ofertas siguen a la vista).
    'job-offer':
      !!facts.patronFound ||
      localJobs(sheet).some((j) => j.status === 'offered') ||
      sheet.jobs.some((j) => j.offeredTurn === sheet.turn && j.status !== 'expired'),
    'starting-rivals': sheet.rivals.length > 0,
    'starting-patrons': sheet.patrons.length > 0,
  }
}

export const STATE_FLAGS: readonly string[] = Object.keys(
  stateFlags({
    turn: 1,
    settings: { crewSize: 6, difficulty: 'normal', storyTrack: false, battleEvents: false, automation: true },
    credits: 0,
    storyPoints: 0,
    crew: [],
    stash: [],
    worlds: [],
    rivals: [],
    patrons: [],
    jobs: [],
    rumors: 0,
    invadedWorlds: [],
    starsOfTheStory: { timeToGo: false, lookedWorse: false, mate: false, luckyShot: false, rainyDay: false },
    victoryProgress: {},
  }),
)

export interface WorldStartPlan {
  ops: SheetOp[]
  lines: string[]
  /** Pasos que este plan resuelve (para marcarlos). */
  steps: string[]
  notes: string[]
}

/**
 * Inicio del Mundo (F2.13): mantenimiento, subida de la deuda y −1 turno en Sick Bay, en una
 * sola confirmación (p.76). Si la deuda llega a 75, la tirada de embargo se hace en su paso.
 * En el turno 1, además, la oferta de cada Patrón inicial (p.24).
 */
export function worldStartPlan(sheet: CampaignSheet, newId: () => string): WorldStartPlan {
  const ops: SheetOp[] = []
  const lines: string[] = []
  const steps: string[] = []
  const notes: string[] = []

  const { counted, cost, detail } = upkeepCost(sheet)
  const paid = Math.min(cost, sheet.credits)
  if (paid) ops.push({ op: 'adjustCounter', counter: 'credits', amount: -paid })
  lines.push(
    `Mantenimiento: ${counted} tripulante${counted === 1 ? '' : 's'} → ${cost} crédito${cost === 1 ? '' : 's'}`,
  )
  notes.push(...detail)
  if (cost > paid)
    notes.push(
      `${cost - paid === 1 ? 'Falta 1 crédito' : `Faltan ${cost - paid} créditos`}: ese número de tripulantes se niega a trabajar este turno (o vende objetos).`,
    )
  steps.push('world.upkeep.pay')

  const debt = sheet.ship?.debt ?? 0
  if (debt > 0) {
    const inc = debtIncrease(debt)
    if (debt + inc >= 75) {
      notes.push('La deuda llega a 75 o más: resuélvela en el paso «Deuda de la nave» (tirada de embargo).')
    } else {
      ops.push({ op: 'adjustShip', field: 'debt', amount: inc })
      lines.push(
        `Deuda: ${debt} → ${debt + inc} (sin pagos; si quieres pagar, usa el paso «Deuda de la nave»)`,
      )
      steps.push('world.upkeep.debt')
    }
  }

  const sick = rosterOf(sheet).filter((c) => c.sickBayTurns > 0)
  for (const c of sick) {
    ops.push({ op: 'adjustCharacter', id: c.id, field: 'sickBayTurns', amount: -1 })
    lines.push(
      c.sickBayTurns === 1
        ? `${c.name} sale de Sick Bay (puede luchar, pero no hace tareas este turno)`
        : `${c.name}: Sick Bay ${c.sickBayTurns} → ${c.sickBayTurns - 1}`,
    )
  }
  if (sick.length) steps.push('world.upkeep.sick-bay')

  const offers = startingPatronOffers(sheet, newId)
  for (const job of offers) {
    ops.push({ op: 'addJob', job })
    lines.push(`Oferta de trabajo de tu Patrón inicial ${jobName(job)}`)
  }
  if (offers.length)
    notes.push(
      'Genera cada oferta en «Generar cada oferta de Patrón» (la tabla Patron fija el tipo del contacto).',
    )
  return { ops, lines, steps, notes }
}

/** Avisos preventivos (F2.17). `traveling`: el jugador ha dicho que viaja este turno. */
export function warnings(sheet: CampaignSheet, opts: { traveling?: boolean } = {}): string[] {
  const out: string[] = []
  if (opts.traveling && (sheet.ship?.hullDamage ?? 0) > 0)
    out.push('Viajar con el casco dañado es peligroso: la nave sufre 3D6 de daño (Emergency Take-off, p.60).')
  const debt = sheet.ship?.debt ?? 0
  if (debt >= 70) out.push(`Deuda de ${debt}: con 75 o más, cada turno puede embargarse la nave (p.76).`)
  for (const j of sheet.jobs)
    if (j.status === 'accepted' && j.deadlineTurn === sheet.turn)
      out.push(`El trabajo de ${jobName(j)} vence este turno: si no lo juegas, cuenta como fracaso.`)
  for (const c of rosterOf(sheet))
    if (c.status === 'active' && !c.equipment.some((i) => i.kind === 'weapon' && !i.damaged))
      out.push(`${c.name} no lleva ningún arma utilizable.`)
  return out
}

// --- Condición de victoria (p.64) ---------------------------------------------------------------

export interface VictoryCondition {
  id: string
  /** Texto del libro. */
  label: string
  target: number
  measure: (sheet: CampaignSheet) => number
}

const turnsPlayed = (s: CampaignSheet) => Math.max(0, s.turn - 1)
const upgradedTimes = (s: CampaignSheet, n: number) =>
  s.crew.map((c) => c.upgradesBought).sort((a, b) => b - a)[n - 1] ?? 0

export const VICTORY_CONDITIONS: readonly VictoryCondition[] = [
  ...[20, 50, 100].map((n) => ({
    id: `turns-${n}`,
    label: `Play ${n} campaign turns`,
    target: n,
    measure: turnsPlayed,
  })),
  ...[3, 5, 10].map((n) => ({
    id: `quests-${n}`,
    label: `Complete ${n} Quests`,
    target: n,
    measure: (s: CampaignSheet) => s.victoryProgress.questsCompleted ?? 0,
  })),
  ...[20, 50, 100].map((n) => ({
    id: `wins-${n}`,
    label: `Win ${n} tabletop battles`,
    target: n,
    measure: (s: CampaignSheet) => s.victoryProgress.battlesWon ?? 0,
  })),
  ...[10, 25].map((n) => ({
    id: `uniques-${n}`,
    label: `Kill ${n} Unique Individuals`,
    target: n,
    measure: (s: CampaignSheet) => s.victoryProgress.uniqueKills ?? 0,
  })),
  {
    id: 'upgrade-1',
    label: 'Upgrade a single character 10 times',
    target: 10,
    measure: (s) => upgradedTimes(s, 1),
  },
  {
    id: 'upgrade-3',
    label: 'Upgrade 3 characters 10 times',
    target: 10,
    measure: (s) => upgradedTimes(s, 3),
  },
  {
    id: 'upgrade-5',
    label: 'Upgrade 5 characters 10 times',
    target: 10,
    measure: (s) => upgradedTimes(s, 5),
  },
  ...(['challenging', 'hardcore', 'insanity'] as const).map((d) => ({
    id: `${d}-50`,
    label: `Play 50 campaign turns in ${d[0]!.toUpperCase()}${d.slice(1)} mode`,
    target: 50,
    measure: (s: CampaignSheet) => (s.settings.difficulty === d ? turnsPlayed(s) : 0),
  })),
]

export function findVictoryCondition(text: string | undefined): VictoryCondition | undefined {
  const t = text?.trim().toLowerCase()
  return t ? VICTORY_CONDITIONS.find((v) => v.label.toLowerCase() === t) : undefined
}

/** Progreso hacia la condición elegida, si es una del libro (F2.18). */
export function victoryProgress(
  sheet: CampaignSheet,
): { condition: VictoryCondition; value: number; done: boolean } | undefined {
  const condition = findVictoryCondition(sheet.settings.victory)
  if (!condition) return undefined
  const value = Math.min(condition.target, condition.measure(sheet))
  return { condition, value, done: value >= condition.target }
}
