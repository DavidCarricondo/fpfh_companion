/**
 * Checks con modificadores (spec §9.1 F2.7–F2.8, M8). Un check es una tirada con fórmula:
 * recibe el estado y las opciones de la situación, devuelve los modificadores con su origen,
 * el total, el umbral y el resultado, y las operaciones que aplica a la hoja (si las hay).
 *
 * Cada fórmula cita su página. Puro: la tirada llega hecha y los ids, con `newId`.
 */
import { enemyCount, hasLieutenant, specialistCount } from './battleSetup'
import {
  allItems,
  battleJob,
  currentWorld,
  isBot,
  jobHas,
  jobName,
  localPatrons,
  localRivals,
  rosterOf,
  UNDETERMINED,
  type CampaignSheet,
  type Character,
} from './campaign'
import { newOffer } from './jobs'
import type { DiceSpec } from './dice'
import { normalizeItemName } from './reference'
import type { SheetOp } from './sheet'

export type TaskId = 'find-patron' | 'train' | 'trade' | 'recruit' | 'explore' | 'track' | 'repair' | 'decoy'

export const TASKS: readonly { id: TaskId; label: string; stepId: string }[] = [
  { id: 'find-patron', label: 'Find a Patron', stepId: 'world.tasks.find-patron' },
  { id: 'train', label: 'Train', stepId: 'world.tasks.train' },
  { id: 'trade', label: 'Trade', stepId: 'world.tasks.trade' },
  { id: 'recruit', label: 'Recruit', stepId: 'world.tasks.recruit' },
  { id: 'explore', label: 'Explore', stepId: 'world.tasks.explore' },
  { id: 'track', label: 'Track', stepId: 'world.tasks.track' },
  { id: 'repair', label: 'Repair your Kit', stepId: 'world.tasks.repair' },
  { id: 'decoy', label: 'Decoy', stepId: 'world.tasks.decoy' },
]

/** Máximo de tripulantes por tarea (p.76). */
export const MAX_PER_TASK = 2

export type OptionValue = number | boolean | string | undefined

export interface CheckContext {
  sheet: CampaignSheet
  /** Opciones elegidas por el jugador; las que faltan toman su valor por defecto. */
  options: Readonly<Record<string, OptionValue>>
  /** Modificadores desactivados por el jugador (F2.7). */
  disabled?: ReadonlySet<string>
  /** Tareas del turno: id de tripulante → tarea. */
  tasks?: Readonly<Record<string, TaskId>>
  /** Flags del turno (resultado de la batalla, tipo de misión…). */
  flags?: Readonly<Record<string, boolean>>
  newId: () => string
}

export interface Choice {
  id: string
  label: string
}

export type CheckOption =
  | { id: string; kind: 'toggle'; label: string; default?: (ctx: CheckContext) => boolean }
  | {
      id: string
      kind: 'count'
      label: string
      min?: number
      max?: number
      default?: (ctx: CheckContext) => number
    }
  | {
      id: string
      kind: 'choice'
      label: string
      choices: (ctx: CheckContext) => Choice[]
      default?: (ctx: CheckContext) => string | undefined
      /** La app propone una al azar (con el `Rng` del panel) y ofrece «Al azar». */
      random?: boolean
    }

export interface CheckModifier {
  id: string
  label: string
  value: number
}

export interface CheckRoll {
  dice: number[]
  natural: number
}

export interface CheckOutcome {
  /** undefined = no hay éxito o fallo (p. ej. un número de enemigos). */
  success?: boolean
  label: string
  ops?: SheetOp[]
  notes?: string[]
}

export interface CheckDef {
  id: string
  name: string
  page: number | number[]
  /** Fórmula resumida (español). */
  formula: string
  /** Dado a tirar; undefined si es un cálculo sin tirada. */
  dice?: (ctx: CheckContext) => DiceSpec | undefined
  /** Umbral para mostrar ("≥ 10", "≤ 3 Rivales"). */
  threshold?: (ctx: CheckContext) => string | undefined
  options?: CheckOption[]
  modifiers?: (ctx: CheckContext) => CheckModifier[]
  /** Qué falta para poder evaluar (p. ej. elegir tripulante). */
  missing?: (ctx: CheckContext) => string[]
  evaluate(ctx: CheckContext, total: number, roll?: CheckRoll): CheckOutcome
}

// --- Ayudas sobre el estado ---------------------------------------------------------------------

const same = (a: string, b: string) => normalizeItemName(a) === normalizeItemName(b)

export function hasItem(sheet: CampaignSheet, name: string): boolean {
  return allItems(sheet).some(({ item }) => !item.damaged && same(item.name, name))
}
export const hasComponent = (sheet: CampaignSheet, name: string) =>
  !!sheet.ship?.components.some((c) => same(c, name))
export const worldHasTrait = (sheet: CampaignSheet, name: string) =>
  !!currentWorld(sheet)?.traits.some((t) => same(t, name))
export const hasTraining = (c: Character, name: string) => c.training.some((t) => same(t, name))
export const isSpecies = (c: Character, name: string) => same(c.species, name)

/** Tripulantes que pueden hacer tareas o ir a la batalla: en activo y no suspendidos. */
export const available = (sheet: CampaignSheet) => rosterOf(sheet).filter((c) => c.status === 'active')

export function assigned(ctx: CheckContext, task: TaskId): Character[] {
  const ids = Object.entries(ctx.tasks ?? {})
    .filter(([, t]) => t === task)
    .map(([id]) => id)
  return ctx.sheet.crew.filter((c) => ids.includes(c.id))
}

/** Rivales en el mundo actual (los que se quedaron en otro mundo no cuentan). */
export { localPatrons, localRivals }

function option<T extends OptionValue>(def: CheckDef, ctx: CheckContext, id: string): T {
  const o = def.options?.find((x) => x.id === id)
  const v = ctx.options[id]
  if (v !== undefined) return v as T
  return (o?.default?.(ctx) ?? (o?.kind === 'toggle' ? false : o?.kind === 'count' ? 0 : undefined)) as T
}

/** Contexto con las opciones resueltas (valores por defecto incluidos). */
export function resolveOptions(def: CheckDef, ctx: CheckContext): CheckContext {
  const options: Record<string, OptionValue> = { ...ctx.options }
  for (const o of def.options ?? []) options[o.id] = option(def, ctx, o.id)
  return { ...ctx, options }
}

const num = (ctx: CheckContext, id: string) => Number(ctx.options[id] ?? 0) || 0
const bool = (ctx: CheckContext, id: string) => ctx.options[id] === true
const str = (ctx: CheckContext, id: string) =>
  typeof ctx.options[id] === 'string' ? (ctx.options[id] as string) : undefined
const charOpt = (ctx: CheckContext, id: string) => ctx.sheet.crew.find((c) => c.id === str(ctx, id))
const mod = (id: string, label: string, value: number): CheckModifier[] =>
  value ? [{ id, label, value }] : []
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

const characterChoices = (ctx: CheckContext): Choice[] =>
  available(ctx.sheet).map((c) => ({ id: c.id, label: c.name }))
const spend = (label = 'Créditos gastados (+1 cada uno)'): CheckOption => ({
  id: 'spend',
  kind: 'count',
  label,
  min: 0,
})
const spendOps = (ctx: CheckContext): SheetOp[] =>
  num(ctx, 'spend') > 0 ? [{ op: 'adjustCounter', counter: 'credits', amount: -num(ctx, 'spend') }] : []

const D6: DiceSpec = 'D6'
const TWO_D6: DiceSpec = '2D6'

// --- Definiciones ------------------------------------------------------------------------------

const fleeInvasion: CheckDef = {
  id: 'flee-invasion',
  name: 'Flee Invasion',
  page: [69, 61, 62],
  formula: '2D6 ≥ 8 para salir del mundo invadido (Shuttle +2, Auto-Turrets +1)',
  dice: () => TWO_D6,
  threshold: () => '≥ 8',
  modifiers: (ctx) => [
    ...mod('shuttle', 'Shuttle', hasComponent(ctx.sheet, 'Shuttle') ? 2 : 0),
    ...mod('turrets', 'Auto-Turrets', hasComponent(ctx.sheet, 'Auto-Turrets') ? 1 : 0),
  ],
  evaluate: (_ctx, total) =>
    total >= 8
      ? {
          success: true,
          label: 'Salís del mundo a tiempo',
          notes: ['Viajáis a un mundo nuevo; sin pagos, compras ni Campaign Event (sí Character Event).'],
        }
      : {
          success: false,
          label: 'No hay tiempo',
          notes: ['Solo Assign Equipment en el Mundo y después una Invasion Battle obligatoria (p.92).'],
        },
}

const rivalFollows: CheckDef = {
  id: 'rival-follows',
  name: 'Check for Rivals',
  page: 72,
  formula: '1D6 por Rival: con 5+ os sigue al nuevo mundo; si no, se queda atrás',
  dice: () => D6,
  threshold: () => '≥ 5',
  options: [
    {
      id: 'rival',
      kind: 'choice',
      label: 'Rival',
      choices: (ctx) => ctx.sheet.rivals.map((r) => ({ id: r.id, label: r.name || r.enemyType })),
    },
  ],
  missing: (ctx) => (ctx.sheet.rivals.some((r) => r.id === str(ctx, 'rival')) ? [] : ['Elige el Rival']),
  evaluate: (ctx, total) => {
    const r = ctx.sheet.rivals.find((x) => x.id === str(ctx, 'rival'))!
    const name = r.name || r.enemyType
    if (total < 5) return { success: false, label: `${name} se queda atrás` }
    return {
      success: true,
      label: `${name} os sigue`,
      ...(ctx.sheet.currentWorldId && r.worldId !== ctx.sheet.currentWorldId
        ? { ops: [{ op: 'updateRival', id: r.id, patch: { worldId: ctx.sheet.currentWorldId } }] }
        : {}),
    }
  },
}

const licence: CheckDef = {
  id: 'licence',
  name: 'Licensing Requirements',
  page: 72,
  formula: '1D6: con 5-6 el mundo exige Freelancer License para los trabajos de Patrón (cuesta 1D6 créditos)',
  dice: () => D6,
  threshold: () => '5-6 exige licencia',
  missing: (ctx) => (currentWorld(ctx.sheet) ? [] : ['Anota antes el mundo actual en la hoja']),
  evaluate: (ctx, total) => {
    const w = currentWorld(ctx.sheet)!
    const required = total >= 5
    const licence = required ? (w.licence === 'owned' ? 'owned' : 'required') : 'none'
    return {
      success: !required,
      label: required ? 'Hace falta licencia' : 'No hace falta licencia',
      ...(licence !== w.licence ? { ops: [{ op: 'updateWorld', id: w.id, patch: { licence } }] } : {}),
      ...(required
        ? { notes: ['Tira 1D6 para su coste en créditos, o intenta falsificarla (forge-licence).'] }
        : {}),
    }
  },
}

const forgeLicence: CheckDef = {
  id: 'forge-licence',
  name: 'Forged License',
  page: [72, 57, 124],
  formula: '1D6 + Savvy ≥ 6: licencia gratis; un 1 natural añade un Rival en este mundo. Un solo intento.',
  dice: () => D6,
  threshold: () => '≥ 6',
  options: [{ id: 'character', kind: 'choice', label: 'Quién lo intenta', choices: characterChoices }],
  missing: (ctx) => [
    ...(charOpt(ctx, 'character') ? [] : ['Elige quién lo intenta']),
    ...(currentWorld(ctx.sheet) ? [] : ['Anota antes el mundo actual en la hoja']),
  ],
  modifiers: (ctx) => {
    const c = charOpt(ctx, 'character')
    return [
      ...mod('savvy', `Savvy de ${c?.name ?? '—'}`, c?.stats.savvy ?? 0),
      ...mod('fake-id', 'Fake ID', hasItem(ctx.sheet, 'Fake ID') ? 1 : 0),
      ...mod('broker', 'Broker training', c && hasTraining(c, 'Broker training') ? 1 : 0),
    ]
  },
  evaluate: (ctx, total, roll) => {
    const w = currentWorld(ctx.sheet)!
    const ops: SheetOp[] = []
    if (total >= 6) ops.push({ op: 'updateWorld', id: w.id, patch: { licence: 'owned' } })
    if (roll?.natural === 1)
      ops.push({
        op: 'addRival',
        rival: { id: ctx.newId(), name: '', enemyType: UNDETERMINED, worldId: w.id, tracked: false },
      })
    return {
      success: total >= 6,
      label: total >= 6 ? 'Licencia conseguida' : 'Sin licencia',
      ops,
      ...(roll?.natural === 1
        ? { notes: ['1 natural: las autoridades locales se lo toman mal (nuevo Rival).'] }
        : {}),
    }
  },
}

/** Tripulantes que cuentan para el mantenimiento: sin Sick Bay ni suspendidos (p.76, p.62). */
export function upkeepCrew(sheet: CampaignSheet): number {
  return rosterOf(sheet).filter((c) => c.status === 'active').length
}

/** Coste de mantenimiento: 1 crédito con 4-6, +1 por cada tripulante por encima de 6 (p.76). */
export function upkeepCost(sheet: CampaignSheet): { counted: number; cost: number; detail: string[] } {
  const detail: string[] = []
  let counted = upkeepCrew(sheet)
  if (hasComponent(sheet, 'Living Quarters')) {
    counted -= 2
    detail.push('Living Quarters: −2 tripulantes')
  }
  if (worldHasTrait(sheet, 'High cost')) {
    counted += 2
    detail.push('High cost: +2 tripulantes')
  }
  counted = Math.max(0, counted)
  const cost = counted === 0 ? 0 : 1 + Math.max(0, counted - 6)
  return { counted, cost, detail }
}

const upkeep: CheckDef = {
  id: 'upkeep',
  name: 'Upkeep',
  page: [76, 62, 75],
  formula: '1 crédito con 4-6 tripulantes, +1 por cada uno por encima de 6; no cuentan los de Sick Bay',
  options: [
    {
      id: 'skip',
      kind: 'toggle',
      label: 'Sin mantenimiento este turno (Colonist ration packs, Basic supplies…)',
    },
  ],
  evaluate: (ctx) => {
    if (bool(ctx, 'skip')) return { success: true, label: 'Sin mantenimiento este turno' }
    const { counted, cost, detail } = upkeepCost(ctx.sheet)
    const paid = Math.min(cost, ctx.sheet.credits)
    const short = cost - paid
    return {
      success: short === 0,
      label: `${plural(counted, 'tripulante', 'tripulantes')}: ${plural(cost, 'crédito', 'créditos')}${short ? ` (faltan ${short})` : ''}`,
      ops: paid ? [{ op: 'adjustCounter', counter: 'credits', amount: -paid }] : [],
      notes: [
        ...detail,
        ...(short
          ? [
              `Por cada crédito que falta, un tripulante se niega a trabajar este turno (${plural(short, 'tripulante', 'tripulantes')}). También puedes vender objetos: 1 crédito cada uno.`,
            ]
          : []),
      ],
    }
  },
}

/** Subida de la deuda al final del paso de deuda: +1, o +2 si se deben 31 o más (p.76). */
export const debtIncrease = (debt: number) => (debt <= 0 ? 0 : debt >= 31 ? 2 : 1)

/** Deuda tras el pago y la subida del turno. */
function projectedDebt(ctx: CheckContext): { pay: number; after: number; inc: number; total: number } {
  const debt = ctx.sheet.ship?.debt ?? 0
  const pay = Math.min(num(ctx, 'payment'), debt, ctx.sheet.credits)
  const after = debt - pay
  const inc = debtIncrease(after)
  return { pay, after, inc, total: after + inc }
}

const shipDebt: CheckDef = {
  id: 'ship-debt',
  name: 'Ship Debt',
  page: 76,
  formula: 'Deuda +1 (+2 si es de 31 o más). Con 75 o más, 2D6: con 2-6 la nave es embargada',
  dice: (ctx) => (projectedDebt(ctx).total >= 75 ? TWO_D6 : undefined),
  threshold: (ctx) => (projectedDebt(ctx).total >= 75 ? '2-6 = embargo' : undefined),
  options: [{ id: 'payment', kind: 'count', label: 'Pago a la deuda (créditos)', min: 0 }],
  missing: (ctx) => (ctx.sheet.ship ? [] : ['No hay nave']),
  evaluate: (ctx, total, roll) => {
    const ship = ctx.sheet.ship!
    const { pay, after, inc } = projectedDebt(ctx)
    const ops: SheetOp[] = []
    if (pay)
      ops.push(
        { op: 'adjustCounter', counter: 'credits', amount: -pay },
        { op: 'adjustShip', field: 'debt', amount: -pay },
      )
    if (inc) ops.push({ op: 'adjustShip', field: 'debt', amount: inc })
    if (after + inc >= 75 && roll && total <= 6) {
      ops.push({ op: 'setShip', ship: null })
      return { success: false, label: 'La nave ha sido embargada', ops }
    }
    return { success: true, label: `Deuda ${ship.debt} → ${after + inc}`, ops }
  },
}

const findPatron: CheckDef = {
  id: 'find-patron',
  name: 'Find a Patron',
  page: [77, 124, 23],
  formula: '1D6 + buscadores + Patrones conocidos + créditos: 5+ una oferta, 6+ dos',
  dice: () => D6,
  threshold: () => '≥ 5',
  options: [
    {
      id: 'searchers',
      kind: 'count',
      label: 'Tripulantes buscando',
      min: 1,
      max: MAX_PER_TASK,
      default: (ctx) => Math.max(1, assigned(ctx, 'find-patron').length),
    },
    spend(),
    {
      id: 'contact',
      kind: 'choice',
      label: 'Con 6+, contacto que ofrece una de las dos (al azar)',
      choices: (ctx) => localPatrons(ctx.sheet).map((p) => ({ id: p.id, label: p.name || p.type })),
      random: true,
    },
  ],
  modifiers: (ctx) => {
    const who = assigned(ctx, 'find-patron')
    return [
      ...mod('searchers', 'buscadores', num(ctx, 'searchers')),
      ...mod('patrons', 'Patrones conocidos', localPatrons(ctx.sheet).length),
      ...mod('spend', 'créditos', num(ctx, 'spend')),
      ...mod('broker', 'Broker training', who.some((c) => hasTraining(c, 'Broker training')) ? 1 : 0),
      ...mod('empath', 'Empath', who.filter((c) => isSpecies(c, 'Empath')).length),
    ]
  },
  evaluate: (ctx, total) => {
    // Una oferta no hace al Patrón contacto (pp.77, 119): se anotan ofertas, no Patrones.
    const found = total >= 6 ? 2 : total >= 5 ? 1 : 0
    const contacts = localPatrons(ctx.sheet)
    // Con 6+ y contactos, una de las dos es de un contacto al azar y la otra, de uno nuevo (p.77).
    const contact =
      found === 2 && contacts.length
        ? (contacts.find((p) => p.id === str(ctx, 'contact')) ?? contacts[0])
        : undefined
    const where = { worldId: ctx.sheet.currentWorldId ?? '', turn: ctx.sheet.turn }
    const offers: SheetOp[] = Array.from({ length: found }, (_, i) => ({
      op: 'addJob',
      job: newOffer({ id: ctx.newId(), ...where }, i === 0 ? contact : undefined),
    }))
    const notes = [
      'Genera cada oferta en «Generar cada oferta de Patrón» y acepta una en «Aceptar o rechazar el trabajo».',
      ...(contact ? [`Una de las ofertas es de tu contacto ${contact.name || contact.type}.`] : []),
    ]
    return {
      success: found > 0,
      label:
        found === 2
          ? 'Dos ofertas: elige uno de los trabajos'
          : found
            ? 'Una oferta de trabajo'
            : 'Nadie ofrece trabajo',
      ops: [...spendOps(ctx), ...offers],
      ...(found ? { notes } : {}),
    }
  },
}

const recruit: CheckDef = {
  id: 'recruit',
  name: 'Recruit',
  page: [78, 23, 57],
  formula:
    'Con menos de 6 tripulantes, automático; si no, 1D6 + reclutadores ≥ 6. Los reclutas llegan con una Handgun',
  dice: (ctx) => (rosterOf(ctx.sheet).length < 6 ? undefined : D6),
  threshold: (ctx) => (rosterOf(ctx.sheet).length < 6 ? undefined : '≥ 6'),
  options: [
    {
      id: 'recruiters',
      kind: 'count',
      label: 'Tripulantes reclutando',
      min: 1,
      max: MAX_PER_TASK,
      default: (ctx) => Math.max(1, assigned(ctx, 'recruit').length),
    },
  ],
  modifiers: (ctx) =>
    rosterOf(ctx.sheet).length < 6
      ? []
      : [
          ...mod('recruiters', 'reclutadores', num(ctx, 'recruiters')),
          ...mod('empath', 'Empath', assigned(ctx, 'recruit').filter((c) => isSpecies(c, 'Empath')).length),
        ],
  evaluate: (ctx, total, roll) => {
    const size = rosterOf(ctx.sheet).length
    const n = roll ? (total >= 6 ? 1 : 0) : Math.min(num(ctx, 'recruiters'), 6 - size)
    const ops: SheetOp[] = Array.from({ length: n }, () => ({
      op: 'addItem' as const,
      item: { id: ctx.newId(), name: 'Hand gun', kind: 'weapon' as const, damaged: false },
    }))
    return {
      success: n > 0,
      label: n ? `${plural(n, 'recluta', 'reclutas')}` : 'Nadie se une',
      ops,
      ...(n
        ? {
            notes: [
              'Crea cada recluta con la Crew Type Table (sin Background, Motivation ni Class). Su Handgun va al Stash.',
            ],
          }
        : {}),
    }
  },
}

const track: CheckDef = {
  id: 'track',
  name: 'Track',
  page: 78,
  formula: '1D6 + rastreadores + créditos ≥ 6: localizas al Rival que elijas',
  dice: () => D6,
  threshold: () => '≥ 6',
  options: [
    {
      id: 'trackers',
      kind: 'count',
      label: 'Tripulantes rastreando',
      min: 1,
      max: MAX_PER_TASK,
      default: (ctx) => Math.max(1, assigned(ctx, 'track').length),
    },
    spend(),
    {
      id: 'rival',
      kind: 'choice',
      label: 'Rival',
      choices: (ctx) => localRivals(ctx.sheet).map((r) => ({ id: r.id, label: r.name || r.enemyType })),
    },
  ],
  missing: (ctx) => (ctx.sheet.rivals.some((r) => r.id === str(ctx, 'rival')) ? [] : ['Elige el Rival']),
  modifiers: (ctx) => [
    ...mod('trackers', 'rastreadores', num(ctx, 'trackers')),
    ...mod('spend', 'créditos', num(ctx, 'spend')),
  ],
  evaluate: (ctx, total) => {
    const r = ctx.sheet.rivals.find((x) => x.id === str(ctx, 'rival'))!
    const ops = spendOps(ctx)
    if (total >= 6) ops.push({ op: 'updateRival', id: r.id, patch: { tracked: true } })
    return {
      success: total >= 6,
      label: total >= 6 ? `${r.name || r.enemyType} localizado: puedes atacarle este turno` : 'Sin rastro',
      ops,
    }
  },
}

const repair: CheckDef = {
  id: 'repair',
  name: 'Repair your Kit',
  page: [78, 57, 58],
  formula:
    '1D6 + Savvy (+1 Engineer) + créditos ≥ 6; un 1 natural siempre falla y el objeto no tiene arreglo',
  dice: () => D6,
  threshold: () => '≥ 6',
  options: [
    {
      id: 'character',
      kind: 'choice',
      label: 'Quién repara',
      choices: characterChoices,
      default: (ctx) => assigned(ctx, 'repair')[0]?.id,
    },
    {
      id: 'item',
      kind: 'choice',
      label: 'Objeto dañado',
      choices: (ctx) =>
        allItems(ctx.sheet)
          .filter(({ item }) => item.damaged)
          .map(({ item }) => ({ id: item.id, label: item.name })),
    },
    spend('Créditos en piezas (+1 cada uno)'),
  ],
  missing: (ctx) => [
    ...(charOpt(ctx, 'character') ? [] : ['Elige quién repara']),
    ...(allItems(ctx.sheet).some(({ item }) => item.id === str(ctx, 'item') && item.damaged)
      ? []
      : ['Elige el objeto dañado']),
  ],
  modifiers: (ctx) => {
    const c = charOpt(ctx, 'character')
    return [
      ...mod('savvy', `Savvy de ${c?.name ?? '—'}`, c?.stats.savvy ?? 0),
      ...mod('engineer', 'Engineer', c && isSpecies(c, 'Engineer') ? 1 : 0),
      ...mod('spend', 'créditos', num(ctx, 'spend')),
      ...mod('repair-bot', 'Repair Bot', hasItem(ctx.sheet, 'Repair Bot') ? 1 : 0),
      ...mod('spare-parts', 'Spare parts', hasItem(ctx.sheet, 'Spare parts') ? 1 : 0),
    ]
  },
  evaluate: (ctx, total, roll) => {
    const itemId = str(ctx, 'item')!
    const name = allItems(ctx.sheet).find(({ item }) => item.id === itemId)?.item.name ?? 'objeto'
    const ops = spendOps(ctx)
    if (roll?.natural === 1) {
      ops.push({ op: 'removeItem', itemId })
      return {
        success: false,
        label: `1 natural: ${name} no tiene arreglo`,
        ops,
        notes: ['Si usaste Spare parts, se gastan (bórralas de la hoja).'],
      }
    }
    if (total >= 6) ops.push({ op: 'updateItem', itemId, patch: { damaged: false } })
    return { success: total >= 6, label: total >= 6 ? `${name} reparado` : `${name} sigue dañado`, ops }
  },
}

const rumorsToQuest: CheckDef = {
  id: 'rumors-to-quest',
  name: 'Resolve Rumors',
  page: 85,
  formula: '1D6 ≤ nº de Rumors: los Rumors se convierten en una Quest',
  dice: () => D6,
  threshold: (ctx) => `≤ ${ctx.sheet.rumors}`,
  missing: (ctx) =>
    ctx.sheet.quest?.active ? ['Ya estás en una Quest'] : ctx.sheet.rumors === 0 ? ['No tienes Rumors'] : [],
  evaluate: (ctx, total) =>
    total <= ctx.sheet.rumors
      ? {
          success: true,
          label: '¡Una Quest!',
          ops: [
            { op: 'setCounter', counter: 'rumors', value: 0 },
            { op: 'setQuest', quest: { active: true, questRumors: 0, finaleNext: false, offWorld: false } },
          ],
          notes: ['Mientras dure la Quest, cada Rumor que recibas es un Quest Rumor.'],
        }
      : { success: false, label: 'Los Rumors no llevan a nada (de momento)' },
}

const rivalsAttack: CheckDef = {
  id: 'rivals-attack',
  name: 'Check for Rivals',
  page: [85, 78],
  formula: '1D6 + Señuelos ≤ nº de Rivales: uno de ellos os encuentra y hay que luchar',
  dice: () => D6,
  threshold: (ctx) => `≤ ${localRivals(ctx.sheet).length}`,
  options: [
    {
      id: 'decoys',
      kind: 'count',
      label: 'Señuelos (Decoy)',
      min: 0,
      max: MAX_PER_TASK,
      default: (ctx) => assigned(ctx, 'decoy').length,
    },
  ],
  modifiers: (ctx) => mod('decoys', 'Señuelos', num(ctx, 'decoys')),
  evaluate: (ctx, total) =>
    total <= localRivals(ctx.sheet).length
      ? { success: false, label: 'Un Rival os ha encontrado: batalla contra él (elígelo al azar)' }
      : { success: true, label: 'Los Rivales no os encuentran' },
}

/** Dado del número de enemigos según el tamaño de tripulación de la campaña (p.92). */
export function enemyNumbersDice(crewSize: number): DiceSpec {
  if (crewSize === 5) return D6
  return { dice: 2, sides: 6, keep: crewSize === 4 ? 'lowest' : 'highest' }
}

const enemyNumbers: CheckDef = {
  id: 'enemy-numbers',
  name: 'Number of Opponents',
  page: [92, 93, 65],
  formula:
    'Tamaño 6: 2D6 el más alto · 5: 1D6 · 4: 2D6 el más bajo; + Numbers del enemigo y ajustes por dificultad',
  dice: (ctx) => enemyNumbersDice(ctx.sheet.settings.crewSize),
  options: [
    { id: 'numbers', kind: 'count', label: 'Numbers del enemigo (+N)', min: -3, max: 6 },
    { id: 'short', kind: 'toggle', label: 'Despliegas 2 o más tripulantes por debajo del tamaño de campaña' },
    {
      id: 'scenario',
      kind: 'count',
      label:
        'Ajustes del escenario (final de Quest o Defend +1, Brought friends o Assault +1, Invasión +2, Small encounter −1…)',
      min: -3,
      max: 4,
    },
  ],
  modifiers: (ctx) => {
    const d = ctx.sheet.settings.difficulty
    return [
      ...mod('numbers', 'Numbers', num(ctx, 'numbers')),
      ...mod('scenario', 'escenario', num(ctx, 'scenario')),
      ...mod('short', 'tripulación reducida', bool(ctx, 'short') ? -1 : 0),
      ...mod(
        'difficulty',
        d === 'hardcore' ? 'Hardcore' : 'Insanity',
        d === 'hardcore' || d === 'insanity' ? 1 : 0,
      ),
    ]
  },
  evaluate: (ctx, total) => {
    const d = ctx.sheet.settings.difficulty
    const n = enemyCount(total, d)
    const notes: string[] = []
    if (d === 'easy' && n < Math.max(1, total))
      notes.push('Easy: se quita un enemigo básico (había 5 o más).')
    if (d === 'challenging' || d === 'hardcore' || d === 'insanity')
      notes.push(
        'Challenging o superior: los dados con 1 o 2 se cuentan como 3 (p.65; p.93 dice repetirlos).',
      )
    const specialists = specialistCount(n, d)
    const parts = [plural(n, 'enemigo', 'enemigos'), plural(specialists, 'Especialista', 'Especialistas')]
    if (hasLieutenant(n)) parts.push('un Lugarteniente (Blade y +1 Combat Skill)')
    return { label: parts.join(' · '), notes }
  },
}

const uniqueIndividual: CheckDef = {
  id: 'unique-individual',
  name: 'Unique Individual',
  page: [93, 94],
  formula: '2D6 (+1 Interested Parties, +1 Hardcore) ≥ 9. No en Invasion ni Roving Threats (salvo Insanity)',
  dice: () => TWO_D6,
  threshold: (ctx) => (ctx.sheet.settings.difficulty === 'insanity' ? '11-12 = dos' : '≥ 9'),
  options: [{ id: 'interested', kind: 'toggle', label: 'Enemigo de Interested Parties' }],
  modifiers: (ctx) =>
    ctx.sheet.settings.difficulty === 'insanity'
      ? []
      : [
          ...mod('interested', 'Interested Parties', bool(ctx, 'interested') ? 1 : 0),
          ...mod('hardcore', 'Hardcore', ctx.sheet.settings.difficulty === 'hardcore' ? 1 : 0),
        ],
  evaluate: (ctx, total) => {
    if (ctx.sheet.settings.difficulty === 'insanity')
      return {
        success: true,
        label: total >= 11 ? 'Dos Unique Individuals' : 'Un Unique Individual (Insanity: siempre)',
      }
    return total >= 9
      ? { success: true, label: 'Hay un Unique Individual (además de los enemigos)' }
      : { success: false, label: 'Sin Unique Individual' }
  },
}

/** Mejor Savvy de la tripulación disponible. */
export function bestSavvy(sheet: CampaignSheet): { value: number; name?: string } {
  let best: Character | undefined
  for (const c of available(sheet)) if (!best || c.stats.savvy > best.stats.savvy) best = c
  return { value: best?.stats.savvy ?? 0, ...(best ? { name: best.name } : {}) }
}

const seizeInitiative: CheckDef = {
  id: 'seize-initiative',
  name: 'Seize the Initiative',
  page: [112, 65, 57, 124],
  formula: '2D6 + mejor Savvy (+1 superados en número, ± enemigo, − dificultad) ≥ 10',
  dice: () => TWO_D6,
  threshold: () => '≥ 10',
  options: [
    { id: 'outnumbered', kind: 'toggle', label: 'Os superan en número' },
    { id: 'hired-muscle', kind: 'toggle', label: 'Enemigo de Hired Muscle' },
    { id: 'enemy', kind: 'count', label: 'Modificador del enemigo', min: -3, max: 3 },
  ],
  modifiers: (ctx) => {
    const best = bestSavvy(ctx.sheet)
    const feral = available(ctx.sheet).some((c) => isSpecies(c, 'Feral'))
    // Con un Feral en la tripulación se ignoran las penalizaciones que impone el enemigo (p.112).
    const enemyPenalty = (v: number) => (feral && v < 0 ? 0 : v)
    const d = ctx.sheet.settings.difficulty
    return [
      // Siempre a la vista, aunque sea +0 (spec §9.2).
      { id: 'savvy', label: `mejor Savvy${best.name ? ` (${best.name})` : ''}`, value: best.value },
      ...mod('outnumbered', 'superados en número', bool(ctx, 'outnumbered') ? 1 : 0),
      ...mod('hired-muscle', 'Hired Muscle', enemyPenalty(bool(ctx, 'hired-muscle') ? -1 : 0)),
      ...mod('enemy', 'enemigo', enemyPenalty(num(ctx, 'enemy'))),
      ...mod(
        'difficulty',
        d === 'hardcore' ? 'Hardcore' : 'Insanity',
        d === 'hardcore' ? -2 : d === 'insanity' ? -3 : 0,
      ),
      ...mod('motion-tracker', 'Motion tracker', hasItem(ctx.sheet, 'Motion tracker') ? 1 : 0),
      ...mod('scanner-bot', 'Scanner bot', hasItem(ctx.sheet, 'Scanner bot') ? 1 : 0),
      ...mod(
        'security',
        'Security training',
        available(ctx.sheet).some((c) => hasTraining(c, 'Security training')) ? 1 : 0,
      ),
    ]
  },
  evaluate: (_ctx, total) =>
    total >= 10
      ? {
          success: true,
          label:
            'Iniciativa: cada tripulante puede mover o disparar antes de la ronda 1 (los disparos impactan solo con 6 natural)',
        }
      : { success: false, label: 'No tomáis la iniciativa' },
}

const rivalStatus: CheckDef = {
  id: 'rival-status',
  name: 'Resolve Rival Status',
  page: 119,
  formula:
    'Contra un Rival y con Held the Field: 1D6 (+1 rastreado, +1 Unique abatido) ≥ 4 lo elimina. Contra otros: con un 1 se vuelven Rivales',
  dice: () => D6,
  threshold: (ctx) =>
    str(ctx, 'rival') ? '≥ 4' : bool(ctx, 'hot-job') ? '1-2 = nuevo Rival' : '1 = nuevo Rival',
  options: [
    {
      id: 'rival',
      kind: 'choice',
      label: 'Rival contra el que luchaste (vacío si no era un Rival)',
      choices: (ctx) => ctx.sheet.rivals.map((r) => ({ id: r.id, label: r.name || r.enemyType })),
    },
    {
      id: 'unique',
      kind: 'toggle',
      label: 'Abatiste a un Unique Individual',
      default: (ctx) => !!ctx.flags?.['unique-killed'],
    },
    {
      id: 'hot-job',
      kind: 'toggle',
      label: 'Hot Job: se vuelven Rivales con 1-2',
      default: (ctx) => {
        const job = paidJob(ctx)
        return !!job && jobHas(job, 'Hot Job')
      },
    },
  ],
  modifiers: (ctx) => {
    const r = ctx.sheet.rivals.find((x) => x.id === str(ctx, 'rival'))
    if (!r) return []
    return [
      ...mod('tracked', 'rastreado', r.tracked ? 1 : 0),
      ...mod('unique', 'Unique abatido', bool(ctx, 'unique') ? 1 : 0),
    ]
  },
  evaluate: (ctx, total, roll) => {
    const r = ctx.sheet.rivals.find((x) => x.id === str(ctx, 'rival'))
    if (r) {
      const name = r.name || r.enemyType
      return total >= 4
        ? {
            success: true,
            label: `${name} ya ha tenido bastante: deja de ser Rival`,
            ops: [{ op: 'removeRival', id: r.id }],
          }
        : {
            success: false,
            label: `${name} sigue siendo Rival`,
            ...(r.tracked ? { ops: [{ op: 'updateRival', id: r.id, patch: { tracked: false } }] } : {}),
          }
    }
    // Hot Job (Hazards, p.84): «you will earn an enemy on 1-2 instead of the normal roll of a 1».
    if (roll && roll.natural <= (bool(ctx, 'hot-job') ? 2 : 1))
      return {
        success: false,
        label: 'Se convierten en Rivales en este mundo',
        ops: [
          {
            op: 'addRival',
            rival: {
              id: ctx.newId(),
              name: '',
              enemyType: UNDETERMINED,
              worldId: ctx.sheet.currentWorldId ?? '',
              tracked: false,
            },
          },
        ],
        notes: ['Criminal Elements: tira 2D6 en su lugar; un 1 en cualquier dado los hace Rivales (p.94).'],
      }
    return { success: true, label: 'Os dejan en paz' }
  },
}

const questProgress: CheckDef = {
  id: 'quest-progress',
  name: 'Quest Progress',
  page: [120, 57],
  formula:
    '1D6 + Quest Rumors (−2 si no ganas): ≤3 callejón sin salida, 4-6 +1 Quest Rumor, 7+ la próxima es la final',
  dice: () => D6,
  options: [
    { id: 'won', kind: 'toggle', label: 'Ganaste la batalla', default: (ctx) => !!ctx.flags?.['battle-won'] },
  ],
  missing: (ctx) => (ctx.sheet.quest?.active ? [] : ['No hay una Quest activa']),
  modifiers: (ctx) => [
    ...mod('rumors', 'Quest Rumors', ctx.sheet.quest?.questRumors ?? 0),
    ...mod('lost', 'no ganaste', bool(ctx, 'won') ? 0 : -2),
    ...mod('analyzer', 'Analyzer', hasItem(ctx.sheet, 'Analyzer') ? 1 : 0),
  ],
  evaluate: (ctx, total) => {
    const q = ctx.sheet.quest!
    const notes =
      total >= 4
        ? [
            'Tira otro D6 sin modificar: con 5-6 el siguiente paso está en otro mundo (Quest: «sigue en otro mundo»).',
          ]
        : []
    if (total >= 7)
      return {
        success: true,
        label: 'La próxima misión de la Quest es la final',
        ops: [{ op: 'setQuest', quest: { ...q, finaleNext: true } }],
        notes: [...notes, 'La final es un Straight-up Fight con +1 enemigo, y son Fearless.'],
      }
    if (total >= 4)
      return {
        success: true,
        label: 'Un paso más cerca: +1 Quest Rumor',
        ops: [{ op: 'setQuest', quest: { ...q, questRumors: q.questRumors + 1 } }],
        notes,
      }
    return { success: false, label: 'Callejón sin salida: la Quest continúa' }
  },
}

/** Trabajo de Patrón de esta batalla (si la batalla es de Patrón). */
const paidJob = (ctx: CheckContext) =>
  ctx.flags?.['patron-job'] ? battleJob(ctx.sheet, ctx.sheet.turn) : undefined

/** ¿Salió bien el trabajo? Cerrado: su estado; aún aceptado: si ganaste cumpliendo el objetivo. */
const jobSucceeded = (ctx: CheckContext) => {
  const job = paidJob(ctx)
  const won = ctx.options.won !== undefined ? ctx.options.won === true : !!ctx.flags?.['battle-won']
  return job?.status === 'done' || (job?.status === 'accepted' && won)
}

const getPaid: CheckDef = {
  id: 'get-paid',
  name: 'Get Paid',
  page: [120, 65, 83],
  formula:
    '1D6 (+1 Easy, + Danger Pay); si ganaste cumpliendo el objetivo, 1-2 cuenta como 3 (no en misiones de Rival). Final de Quest o «roll twice»: 2D6 el mejor (+1 en la final)',
  dice: (ctx) =>
    bool(ctx, 'invasion')
      ? undefined
      : bool(ctx, 'finale') || bool(ctx, 'roll-twice')
        ? { dice: 2, sides: 6, keep: 'highest' }
        : D6,
  options: [
    {
      id: 'won',
      kind: 'toggle',
      label: 'Ganaste cumpliendo el objetivo',
      default: (ctx) => !!ctx.flags?.['battle-won'],
    },
    {
      id: 'rival',
      kind: 'toggle',
      label: 'Misión contra un Rival',
      default: (ctx) => !!ctx.flags?.['rival-battle'],
    },
    { id: 'finale', kind: 'toggle', label: 'Era la misión final de una Quest' },
    {
      id: 'invasion',
      kind: 'toggle',
      label: 'Invasion Battle (sin paga)',
      default: (ctx) => !!ctx.flags?.['invasion-battle'],
    },
    {
      id: 'danger-pay',
      kind: 'count',
      label: 'Danger Pay del Patrón',
      min: 0,
      default: (ctx) => {
        const job = paidJob(ctx)
        if (!job) return 0
        // Demanding: el Danger Pay solo se cobra si la misión sale bien (pp.83-84).
        if (jobHas(job, 'Demanding') && !jobSucceeded(ctx)) return 0
        return job.dangerPay
      },
    },
    {
      id: 'roll-twice',
      kind: 'toggle',
      label: '«Roll twice»: 2 dados, el más alto (Danger Pay)',
      default: (ctx) => !!paidJob(ctx)?.payRollTwice,
    },
  ],
  modifiers: (ctx) =>
    bool(ctx, 'invasion')
      ? []
      : [
          ...mod('finale', 'final de Quest', bool(ctx, 'finale') ? 1 : 0),
          ...mod('easy', 'Easy', ctx.sheet.settings.difficulty === 'easy' ? 1 : 0),
          ...mod('danger-pay', 'Danger Pay', num(ctx, 'danger-pay')),
        ],
  evaluate: (ctx, total, roll) => {
    if (bool(ctx, 'invasion')) return { label: 'Invasion Battle: no hay paga' }
    let pay = total
    const notes: string[] = []
    // "Treat any roll of 1 or 2 as a 3" si ganaste el objetivo (salvo misiones de Rival).
    const die = roll ? roll.natural : 3
    if (bool(ctx, 'won') && !bool(ctx, 'rival') && die <= 2) {
      pay += 3 - die
      notes.push(`Objetivo cumplido: el ${die} cuenta como 3.`)
    }
    const job = paidJob(ctx)
    if (job) {
      const ok = jobSucceeded(ctx)
      if (jobHas(job, 'Demanding') && !ok)
        notes.push(`${jobName(job)} es Demanding: sin Danger Pay al fallar.`)
      else if (!ok)
        notes.push('Danger Pay al fallar: se cobra porque el trabajo se intentó (interpretación de la app).')
      if (job.benefits)
        notes.push(
          ok
            ? `Benefit: ${job.benefits} — se cobra (aplícalo a mano).`
            : `Benefit: ${job.benefits} — no se cobra (solo con éxito).`,
        )
    }
    return {
      label: `+${plural(pay, 'crédito', 'créditos')}`,
      ops: [{ op: 'adjustCounter', counter: 'credits', amount: pay }],
      notes,
    }
  },
}

const invasion: CheckDef = {
  id: 'invasion',
  name: 'Check for Invasion!',
  page: [121, 65, 126],
  formula: '2D6 (+1 Invasion Evidence, −1 Held the Field, + dificultad) ≥ 9: el mundo va a ser invadido',
  dice: () => TWO_D6,
  threshold: () => '≥ 9',
  options: [
    { id: 'evidence', kind: 'toggle', label: 'Encontraste Invasion Evidence' },
    {
      id: 'held',
      kind: 'toggle',
      label: 'Held the Field',
      default: (ctx) => !!ctx.flags?.['held-the-field'],
    },
    { id: 'war-rumors', kind: 'toggle', label: 'Rumores de guerra en este planeta (Campaign Event: +2)' },
  ],
  missing: (ctx) => (currentWorld(ctx.sheet) ? [] : ['Anota antes el mundo actual en la hoja']),
  modifiers: (ctx) => {
    const d = ctx.sheet.settings.difficulty
    return [
      ...mod('evidence', 'Invasion Evidence', bool(ctx, 'evidence') ? 1 : 0),
      ...mod('held', 'Held the Field', bool(ctx, 'held') ? -1 : 0),
      ...mod(
        'difficulty',
        d === 'hardcore' ? 'Hardcore' : 'Insanity',
        d === 'hardcore' ? 2 : d === 'insanity' ? 3 : 0,
      ),
      ...mod('war-rumors', 'rumores de guerra', bool(ctx, 'war-rumors') ? 2 : 0),
    ]
  },
  evaluate: (ctx, total) => {
    const w = currentWorld(ctx.sheet)!
    if (total < 9) return { success: true, label: 'El mundo no será invadido' }
    return {
      success: false,
      label: `${w.name} va a ser invadido: el próximo turno hay que huir (Flee Invasion)`,
      ops: [
        { op: 'updateWorld', id: w.id, patch: { invaded: true } },
        {
          op: 'setInvaded',
          worldId: w.id,
          warBonus: ctx.sheet.invadedWorlds.find((x) => x.worldId === w.id)?.warBonus ?? 0,
        },
      ],
    }
  },
}

const advancedTraining: CheckDef = {
  id: 'advanced-training',
  name: 'Advanced Training',
  page: 124,
  formula: 'Pagar 1 crédito de solicitud y 2D6 ≥ 4 para ser admitido (un intento por turno)',
  dice: () => TWO_D6,
  threshold: () => '≥ 4',
  options: [{ id: 'character', kind: 'choice', label: 'Quién lo solicita', choices: characterChoices }],
  missing: (ctx) => [
    ...(charOpt(ctx, 'character') ? [] : ['Elige quién lo solicita']),
    ...(ctx.sheet.credits >= 1 ? [] : ['Hace falta 1 crédito para la solicitud']),
  ],
  modifiers: (ctx) => {
    const c = charOpt(ctx, 'character')
    return mod('broker', 'Broker training', c && hasTraining(c, 'Broker training') ? 1 : 0)
  },
  evaluate: (_ctx, total) => ({
    success: total >= 4,
    label:
      total >= 4
        ? 'Admitido: elige el curso y págalo (XP, créditos o ambos)'
        : 'Rechazado: puedes volver a intentarlo otro turno',
    ops: [{ op: 'adjustCounter', counter: 'credits', amount: -1 }],
  }),
}

const galacticWar: CheckDef = {
  id: 'galactic-war',
  name: 'Galactic War Progress',
  page: 126,
  formula:
    '2D6 + bonus acumulado por cada planeta invadido que sigues: 2-4 perdido, 5-7 sin cambios, 8-9 +1 al bonus, 10+ Unity vence',
  dice: () => TWO_D6,
  options: [
    {
      id: 'world',
      kind: 'choice',
      label: 'Planeta',
      choices: (ctx) =>
        ctx.sheet.invadedWorlds.map((iw) => ({
          id: iw.worldId,
          label: ctx.sheet.worlds.find((w) => w.id === iw.worldId)?.name ?? 'Mundo',
        })),
      default: (ctx) =>
        ctx.sheet.invadedWorlds.length === 1 ? ctx.sheet.invadedWorlds[0]!.worldId : undefined,
    },
  ],
  missing: (ctx) =>
    ctx.sheet.invadedWorlds.some((w) => w.worldId === str(ctx, 'world')) ? [] : ['Elige el planeta'],
  modifiers: (ctx) =>
    mod(
      'bonus',
      'Making Ground',
      ctx.sheet.invadedWorlds.find((w) => w.worldId === str(ctx, 'world'))?.warBonus ?? 0,
    ),
  evaluate: (ctx, total) => {
    const worldId = str(ctx, 'world')!
    const iw = ctx.sheet.invadedWorlds.find((w) => w.worldId === worldId)!
    if (total <= 4)
      return {
        success: false,
        label: 'Lost to Unity: el planeta cae y no se puede volver',
        ops: [{ op: 'setInvaded', worldId, warBonus: null }],
      }
    if (total <= 7) return { label: 'Contested: sin cambios' }
    if (total <= 9)
      return {
        success: true,
        label: 'Making Ground: +1 a las próximas tiradas',
        ops: [{ op: 'setInvaded', worldId, warBonus: iw.warBonus + 1 }],
      }
    const ops: SheetOp[] = [{ op: 'setInvaded', worldId, warBonus: null }]
    if (ctx.sheet.worlds.some((w) => w.id === worldId))
      ops.push({ op: 'updateWorld', id: worldId, patch: { invaded: false } })
    return {
      success: true,
      label: 'Unity Victorious: se puede volver; las tiradas de Invasion aquí tienen −2',
      ops,
    }
  },
}

const startingStoryPoints: CheckDef = {
  id: 'starting-story-points',
  name: 'Starting story points',
  page: 66,
  formula:
    '1D6+1 (Hardcore −1; Insanity: ninguno). Primera partida: tira dos veces y quédate con el mejor; +1 si tienes Five Parsecs, Five Klicks y Five Leagues',
  dice: (ctx) =>
    ctx.sheet.settings.difficulty === 'insanity'
      ? undefined
      : bool(ctx, 'first-time')
        ? { dice: 2, sides: 6, keep: 'highest' }
        : D6,
  options: [
    { id: 'first-time', kind: 'toggle', label: 'Primera partida (o enseñando a alguien)' },
    { id: 'all-games', kind: 'toggle', label: 'Tienes Five Parsecs, Five Klicks y Five Leagues' },
    { id: 'elite', kind: 'count', label: 'Elite Ranks (+1 cada uno)', min: 0 },
  ],
  modifiers: (ctx) =>
    ctx.sheet.settings.difficulty === 'insanity'
      ? []
      : [
          ...mod('base', 'base', 1),
          ...mod('hardcore', 'Hardcore', ctx.sheet.settings.difficulty === 'hardcore' ? -1 : 0),
          ...mod('all-games', 'los tres juegos', bool(ctx, 'all-games') ? 1 : 0),
          ...mod('elite', 'Elite Ranks', num(ctx, 'elite')),
        ],
  evaluate: (ctx, total) => {
    const value = ctx.sheet.settings.difficulty === 'insanity' ? 0 : Math.max(0, total)
    return {
      label:
        ctx.sheet.settings.difficulty === 'insanity'
          ? 'Insanity: sin puntos de historia'
          : `${plural(value, 'punto', 'puntos')} de historia`,
      ops: [{ op: 'setCounter', counter: 'storyPoints', value }],
      notes: ['No se pueden usar durante la creación de la tripulación inicial.'],
    }
  },
}

const startingCredits: CheckDef = {
  id: 'starting-credits',
  name: 'Starting credits',
  page: 28,
  formula: '1 crédito por tripulante (además de los créditos de Background, Motivation y Class)',
  evaluate: (ctx) => {
    const n = rosterOf(ctx.sheet).length
    return {
      label: `+${plural(n, 'crédito', 'créditos')}`,
      ops: n ? [{ op: 'adjustCounter', counter: 'credits', amount: n }] : [],
    }
  },
}

export const CHECKS: readonly CheckDef[] = [
  fleeInvasion,
  rivalFollows,
  licence,
  forgeLicence,
  upkeep,
  shipDebt,
  findPatron,
  recruit,
  track,
  repair,
  rumorsToQuest,
  rivalsAttack,
  enemyNumbers,
  uniqueIndividual,
  seizeInitiative,
  rivalStatus,
  questProgress,
  getPaid,
  invasion,
  advancedTraining,
  galacticWar,
  startingStoryPoints,
  startingCredits,
]

/** Ids de checks implementados: `validate:content` comprueba `step.check` contra esta lista. */
export const KNOWN_CHECKS: readonly string[] = CHECKS.map((c) => c.id)

export const getCheck = (id: string) => CHECKS.find((c) => c.id === id)

// --- Evaluación --------------------------------------------------------------------------------

export interface CheckResult {
  modifiers: (CheckModifier & { enabled: boolean })[]
  dice?: DiceSpec
  threshold?: string
  missing: string[]
  /** Solo si hay tirada (o no hace falta) y no falta nada. */
  total?: number
  outcome?: CheckOutcome
}

/** Resuelve un check: opciones por defecto, modificadores, total y resultado. */
export function runCheck(def: CheckDef, raw: CheckContext, roll?: CheckRoll): CheckResult {
  const ctx = resolveOptions(def, raw)
  const dice = def.dice?.(ctx)
  const modifiers = (def.modifiers?.(ctx) ?? []).map((m) => ({ ...m, enabled: !ctx.disabled?.has(m.id) }))
  const missing = def.missing?.(ctx) ?? []
  const threshold = def.threshold?.(ctx)
  const base = { modifiers, missing, ...(dice ? { dice } : {}), ...(threshold ? { threshold } : {}) }
  if (missing.length || (dice && !roll)) return base
  const total = (roll?.natural ?? 0) + modifiers.filter((m) => m.enabled).reduce((a, m) => a + m.value, 0)
  return { ...base, total, outcome: def.evaluate(ctx, total, roll) }
}

/** "7 + 2 mejor Savvy (Nada) − 1 Hired Muscle = 8 (≥ 10)"; vacío si no hay tirada ni modificadores. */
export function formatCheckCalc(res: CheckResult, roll?: CheckRoll): string {
  const mods = res.modifiers.filter((m) => m.enabled)
  if (!roll && mods.length === 0) return ''
  const parts = mods.map((m) => `${m.value < 0 ? '−' : '+'} ${Math.abs(m.value)} ${m.label}`)
  const head = roll ? [String(roll.natural), ...parts] : [parts.join(' ').replace(/^\+ /, '')]
  const calc = roll && mods.length === 0 ? String(res.total) : `${head.join(' ')} = ${res.total}`
  return `${calc}${res.threshold ? ` (${res.threshold})` : ''}`
}

/** "Seize the Initiative [7 + 2 mejor Savvy (Nada) = 9 (≥ 10)]: ✗ No tomáis la iniciativa" */
export function formatCheckLine(def: CheckDef, res: CheckResult, roll?: CheckRoll): string {
  const calc = formatCheckCalc(res, roll)
  const verdict = res.outcome?.success === true ? '✓ ' : res.outcome?.success === false ? '✗ ' : ''
  return `${def.name}${calc ? ` [${calc}]` : ''}: ${verdict}${res.outcome?.label ?? ''}`
}

// --- XP y mejoras (p.123) -----------------------------------------------------------------------

export interface XpInput {
  casualty: boolean
  won: boolean
  firstCasualty: boolean
  killedUnique: boolean
  easy: boolean
  questFinale: boolean
  /** Huyó del campo en las rondas 1-2: sin XP. */
  fledEarly: boolean
}

/** XP de un tripulante tras la batalla, con el desglose (Bots: ninguno). */
export function battleXp(c: Character, x: XpInput): { xp: number; parts: string[] } {
  if (isBot(c)) return { xp: 0, parts: ['Bot: no gana XP'] }
  if (x.fledEarly) return { xp: 0, parts: ['huyó en las rondas 1-2: sin XP'] }
  const parts: [string, number][] = [
    x.casualty ? ['baja', 1] : x.won ? ['sobrevivió y ganó', 3] : ['sobrevivió sin ganar', 2],
  ]
  if (x.firstCasualty) parts.push(['primera baja enemiga', 1])
  if (x.killedUnique) parts.push(['abatió a un Unique Individual', 1])
  if (x.easy) parts.push(['Easy', 1])
  if (x.questFinale) parts.push(['final de Quest', 1])
  return { xp: parts.reduce((a, [, v]) => a + v, 0), parts: parts.map(([l, v]) => `+${v} ${l}`) }
}
