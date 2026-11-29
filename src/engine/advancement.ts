/**
 * Mejoras de personaje con la Ability Increase Table (p.123, F2.15) y cursos de Advanced Training
 * (p.124). Puro: recibe las filas de las tablas de referencia.
 */
import { isBot, STAT_IDS, type CampaignSheet, type Character, type StatId } from './campaign'
import { parseStat } from './reference'
import { STAT_LABELS, type SheetOp } from './sheet'
import type { TableRow } from './types'
import { hasTraining, isSpecies } from './checks'

export interface UpgradeOption {
  stat: StatId
  cost: number
  max: number
  current: number
  payWith: 'xp' | 'credits'
  allowed: boolean
  reason?: string
}

const statOf = (name: string): StatId | undefined =>
  STAT_IDS.find((s) => STAT_LABELS[s].toLowerCase() === name.trim().toLowerCase())

/** Restricciones de especie tomadas del texto de sus filas (p.16-23). */
const NO_UPGRADE: Readonly<Record<string, StatId[]>> = {
  'Assault Bot': ['savvy'], // "Savvy is +0 and cannot be upgraded"
  'De-converted': ['savvy'], // "Savvy can never be improved"
  'Emo-suppressed': ['luck'], // "Can never receive any Luck points"
}

export function upgradeOptions(
  c: Character,
  rows: readonly TableRow[],
  sheet: CampaignSheet,
): UpgradeOption[] {
  const bot = isBot(c)
  // Bot technician: las mejoras de Bot cuestan 1 crédito menos (p.124).
  const botDiscount = sheet.crew.some(
    (x) => x.status !== 'dead' && x.status !== 'left' && hasTraining(x, 'Bot technician'),
  )
    ? 1
    : 0
  const out: UpgradeOption[] = []
  for (const row of rows) {
    const stat = statOf(row.result)
    if (!stat) continue
    const xpCost = parseStat(row.fields?.xpCost)
    const maxText = String(row.fields?.max ?? '')
    let max = parseStat(maxText)
    const human = /\((\d+) Human\)/i.exec(maxText)
    if (human && c.type === 'human') max = Number(human[1])
    if (stat === 'toughness' && isSpecies(c, 'Engineer')) max = Math.min(max, 4) // p.123
    const cost = bot ? Math.max(0, xpCost - botDiscount) : xpCost
    const current = c.stats[stat]
    const base = { stat, cost, max, current, payWith: bot ? ('credits' as const) : ('xp' as const) }
    let reason: string | undefined
    if (NO_UPGRADE[c.species]?.includes(stat)) reason = 'No se puede mejorar (especie)'
    else if (current >= max) reason = 'Ya está al máximo'
    else if (bot && c.botUpgrades?.includes(stat)) reason = 'Los Bots mejoran cada atributo una sola vez'
    else if (bot ? sheet.credits < cost : c.xp < cost) reason = bot ? 'Faltan créditos' : 'Falta XP'
    out.push({ ...base, allowed: !reason, ...(reason ? { reason } : {}) })
  }
  return out
}

/** Operaciones para comprar una mejora (+1 al atributo). */
export function upgradeOps(c: Character, o: UpgradeOption): SheetOp[] {
  const ops: SheetOp[] = [{ op: 'adjustCharacter', id: c.id, field: o.stat, amount: 1 }]
  if (o.payWith === 'xp') ops.push({ op: 'adjustCharacter', id: c.id, field: 'xp', amount: -o.cost })
  else {
    ops.push({ op: 'adjustCounter', counter: 'credits', amount: -o.cost })
    ops.push({ op: 'updateCharacter', id: c.id, patch: { botUpgrades: [...(c.botUpgrades ?? []), o.stat] } })
  }
  ops.push({ op: 'adjustCharacter', id: c.id, field: 'upgradesBought', amount: 1 })
  return ops
}

export interface CourseOption {
  name: string
  cost: number
  allowed: boolean
  reason?: string
}

/**
 * Cursos de Advanced Training (p.124): uno por tripulante; se paga con XP, créditos o ambos
 * (Bots, solo créditos). Ferals: Security training −2.
 */
export function courseOptions(c: Character, rows: readonly TableRow[], sheet: CampaignSheet): CourseOption[] {
  return rows.map((row) => {
    let cost = parseStat(row.fields?.cost)
    if (isSpecies(c, 'Feral') && /security training/i.test(row.result)) cost -= 2
    const budget = sheet.credits + (isBot(c) ? 0 : c.xp)
    const reason =
      c.training.length > 0 ? 'Ya tiene un curso' : budget < cost ? 'No alcanza (XP + créditos)' : undefined
    return { name: row.result, cost, allowed: !reason, ...(reason ? { reason } : {}) }
  })
}

/** Pagar un curso: primero con `xpUsed` de XP y el resto en créditos. */
export function courseOps(c: Character, course: CourseOption, xpUsed: number): SheetOp[] {
  const xp = isBot(c) ? 0 : Math.max(0, Math.min(xpUsed, c.xp, course.cost))
  const credits = course.cost - xp
  const ops: SheetOp[] = []
  if (xp) ops.push({ op: 'adjustCharacter', id: c.id, field: 'xp', amount: -xp })
  if (credits) ops.push({ op: 'adjustCounter', counter: 'credits', amount: -credits })
  ops.push({ op: 'updateCharacter', id: c.id, patch: { training: [...c.training, course.name] } })
  return ops
}
