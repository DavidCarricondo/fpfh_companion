/**
 * Efectos de las filas de tabla sobre la hoja (spec F2.9–F2.10, M7).
 *
 * Una fila declara `effects`; al confirmarla, la app pide lo que falte (a quién afecta, qué
 * objeto, cuánto sacó el dado de una cantidad como "1D6") y traduce los efectos a `SheetOp`.
 * La vista previa son las líneas de `runOps` sobre esas operaciones. Lo que no se modela se
 * queda en el texto de la fila y se aplica a mano desde la hoja (regla del 80 %).
 *
 * Puro: los ids nuevos llegan con `newId` y los dados, ya tirados, en `choices.dice`.
 */
import { diceRange, isDiceFormula, parseDiceNotation, type DiceObject } from './dice'
import {
  emptyStats,
  isBot,
  rosterOf,
  UNDETERMINED,
  type CampaignSheet,
  type Character,
  type CharacterType,
  type ItemKind,
  type JobPart,
  type StatId,
} from './campaign'
import { jobPartOp } from './jobs'
import { parseStat } from './reference'
import type { SheetOp } from './sheet'
import type { Effect, TableDef, TableRow } from './types'

/** Cantidad fija o fórmula del libro: 3, '1D6', '1D6+2', '1D3+1', '2D6 keep highest'. */
export type Amount = number | string

export type EffectDef =
  | { type: 'credits'; amount: Amount }
  | { type: 'storyPoints'; amount: Amount }
  /** Quest Rumors: si hay una Quest activa, van a la Quest (p.85). */
  | { type: 'rumors'; amount: Amount }
  | { type: 'debt'; amount: Amount }
  | { type: 'hullDamage'; amount: Amount }
  | { type: 'xp'; amount: Amount }
  /** Todos los tripulantes en activo que ganan XP (no Bots). */
  | { type: 'xpAll'; amount: Amount }
  | { type: 'stat'; stat: StatId; amount: number }
  | { type: 'sickBay'; turns: Amount }
  /** Muerte (o destrucción de un Bot). Con Luck, sobrevive y la pierde toda (p.121). */
  | { type: 'death' }
  | { type: 'damageItem' }
  | { type: 'damageAllEquipment' }
  | { type: 'loseEquipment' }
  | { type: 'addRival' }
  /**
   * Tipo de enemigo del Rival = nombre de la fila: completa el primer Rival «Por determinar»
   * o, si no hay ninguno, crea uno. Lo añade el paso «Rivales iniciales» (`stepEffects`).
   */
  | { type: 'rivalType' }
  | { type: 'addPatron' }
  /**
   * La fila se escribe en la oferta de trabajo elegida (`choices.job`): tipo de Patrón, Danger Pay,
   * plazo, Benefits, Hazards o Conditions. Lo añade el paso «Generar cada oferta de Patrón».
   */
  | { type: 'job'; part: JobPart }
  /** Objeto con el nombre de la fila (o `name`). */
  | { type: 'addItem'; kind: ItemKind; name?: string }
  /** Perfil base de la especie de la fila: crea un tripulante o cambia uno existente. */
  | { type: 'profile'; crewType: CharacterType }
  /** Background / Motivation / Class = nombre de la fila. */
  | { type: 'origin'; field: 'background' | 'motivation' | 'class' }
  /** Rasgo del mundo actual = nombre de la fila. Lo añade la tabla World Traits (`stepEffects`). */
  | { type: 'worldTrait' }
  /** Nave nueva desde la Ship Table: tipo, Hull Points, deuda y rasgos de la fila. */
  | { type: 'ship' }

export type EffectType = EffectDef['type']

export const EFFECT_TYPES: readonly EffectType[] = [
  'credits',
  'storyPoints',
  'rumors',
  'debt',
  'hullDamage',
  'xp',
  'xpAll',
  'stat',
  'sickBay',
  'death',
  'damageItem',
  'damageAllEquipment',
  'loseEquipment',
  'addRival',
  'rivalType',
  'addPatron',
  'job',
  'addItem',
  'profile',
  'origin',
  'worldTrait',
  'ship',
]

/** Efectos que actúan sobre un tripulante elegido. */
const TARGETED: ReadonlySet<EffectType> = new Set([
  'xp',
  'stat',
  'sickBay',
  'death',
  'damageItem',
  'damageAllEquipment',
  'loseEquipment',
  'profile',
  'origin',
])

export const NEW_CHARACTER = 'new'

export { UNDETERMINED }

/** Subtablas de Enemy Encounter Category: su fila es el tipo de enemigo (p.94). */
const ENEMY_SUBTABLES: ReadonlySet<string> = new Set([
  'criminal-elements',
  'hired-muscle',
  'interested-parties',
  'roving-threats',
])

/** Tablas de «Generar cada oferta de Patrón» y la parte de la oferta que rellena cada una (pp.83-84). */
export const JOB_TABLES: Readonly<Record<string, JobPart>> = {
  patron: 'patron',
  'danger-pay': 'dangerPay',
  'time-frame': 'timeFrame',
  'patron-benefits': 'benefits',
  'patron-hazards': 'hazards',
  'patron-conditions': 'conditions',
}

export const JOB_STEP = 'world.jobs.roll'

/**
 * Efectos que añade el paso desde el que se tira (no la fila): en «Rivales iniciales», la
 * subtabla de enemigo da el tipo del Rival; en «Generar cada oferta de Patrón», cada tabla de
 * Patrón escribe en la oferta elegida. Fuera de esos pasos las mismas filas no tocan la hoja.
 * World Traits anota siempre el rasgo en el mundo actual (p.72), se tire desde donde se tire.
 */
export function stepEffects(stepId: string | undefined, tableId: string): EffectDef[] {
  if (stepId === 'creation.start.rivals' && ENEMY_SUBTABLES.has(tableId)) return [{ type: 'rivalType' }]
  if (stepId === JOB_STEP && tableId in JOB_TABLES) return [{ type: 'job', part: JOB_TABLES[tableId]! }]
  if (tableId === 'world-traits') return [{ type: 'worldTrait' }]
  return []
}

export interface DiceNeed {
  /** Índice del efecto en la fila. */
  index: number
  /** Fórmula completa ("1D6+20") y la parte que tira el jugador ("1D6"). */
  formula: string
  rolled: string
  /** Lo que se tira (sin el +N), para "Tirar por mí". */
  spec: DiceObject
  plus: number
  min: number
  max: number
  label: string
}

export interface EffectNeeds {
  /** Hay que elegir tripulante; `allowNew` si puede ser uno nuevo (perfil). */
  target?: { allowNew: boolean }
  /** Hay que elegir un objeto del tripulante elegido. */
  item?: boolean
  /** Los objetos nuevos pueden ir a un tripulante en vez de al Stash. */
  itemDestination?: boolean
  dice: DiceNeed[]
}

export interface EffectChoices {
  /** Id del tripulante, o NEW_CHARACTER. */
  target?: string
  item?: string
  /** Nombre del tripulante nuevo. */
  name?: string
  /** Destino de los objetos nuevos (id de tripulante); sin él, al Stash. */
  to?: string
  /** Resultado de la parte tirada de cada cantidad, por índice de efecto. */
  dice?: Record<number, number>
  /** Oferta de trabajo a la que van los efectos `job`. */
  job?: string
}

export const asEffects = (effects: readonly Effect[] | undefined): EffectDef[] =>
  (effects ?? []) as unknown as EffectDef[]

const LABELS: Record<EffectType, string> = {
  credits: 'créditos',
  storyPoints: 'puntos de historia',
  rumors: 'Rumors',
  debt: 'deuda',
  hullDamage: 'daño de casco',
  xp: 'XP',
  xpAll: 'XP para todos',
  stat: 'atributo',
  sickBay: 'turnos en Sick Bay',
  death: 'muerte',
  damageItem: 'objeto dañado',
  damageAllEquipment: 'equipo dañado',
  loseEquipment: 'equipo perdido',
  addRival: 'Rival',
  rivalType: 'tipo de Rival',
  addPatron: 'Patrón',
  job: 'oferta de trabajo',
  addItem: 'objeto',
  profile: 'perfil',
  origin: 'origen',
  worldTrait: 'rasgo del mundo',
  ship: 'nave',
}

function amountOf(e: EffectDef, row: TableRow): Amount | undefined {
  switch (e.type) {
    case 'credits':
    case 'storyPoints':
    case 'rumors':
    case 'debt':
    case 'hullDamage':
    case 'xp':
    case 'xpAll':
      return e.amount
    case 'sickBay':
      return e.turns
    case 'ship':
      return row.fields?.debt
    default:
      return undefined
  }
}

/** Lo que hay que preguntar al jugador antes de aplicar los efectos de una fila. */
export function effectNeeds(effects: readonly EffectDef[], row: TableRow): EffectNeeds {
  const needs: EffectNeeds = { dice: [] }
  effects.forEach((e, index) => {
    if (TARGETED.has(e.type))
      needs.target = { allowNew: (needs.target?.allowNew ?? false) || e.type === 'profile' }
    if (e.type === 'damageItem') needs.item = true
    if (e.type === 'addItem') needs.itemDestination = true
    const amount = amountOf(e, row)
    if (amount !== undefined && typeof amount === 'string' && isDiceFormula(amount)) {
      const d = parseDiceNotation(amount)
      const rolled: DiceObject = { dice: d.dice, sides: d.sides, ...(d.keep ? { keep: d.keep } : {}) }
      const { min, max } = diceRange(rolled)
      const base = `${d.dice === 1 ? '1' : d.dice}D${d.sides}`
      needs.dice.push({
        index,
        formula: amount,
        rolled: d.keep ? `${base} (el ${d.keep === 'highest' ? 'más alto' : 'más bajo'})` : base,
        spec: rolled,
        plus: d.plus,
        min,
        max,
        label: e.type === 'ship' ? 'deuda' : LABELS[e.type],
      })
    }
  })
  return needs
}

export interface EffectInput {
  table: TableDef
  row: TableRow
  sheet: CampaignSheet
  choices: EffectChoices
  newId: () => string
}

export interface EffectPlan {
  ops: SheetOp[]
  /** Datos que faltan para poder aplicar (en español). Vacío = listo. */
  missing: string[]
  /** Aclaraciones para el jugador (lo que la app no hace sola). */
  notes: string[]
}

/** Valor de una cantidad con el dado ya tirado. */
function resolveAmount(
  amount: Amount | undefined,
  index: number,
  choices: EffectChoices,
): number | undefined {
  if (amount === undefined) return 0
  if (typeof amount === 'number') return amount
  if (!isDiceFormula(amount)) {
    const n = parseStat(amount)
    return Number.isNaN(n) ? undefined : n
  }
  const rolled = choices.dice?.[index]
  if (rolled === undefined) return undefined
  return rolled + parseDiceNotation(amount).plus
}

function newCharacter(id: string, name: string, row: TableRow, crewType: CharacterType): Character {
  return {
    id,
    name,
    isLeader: false,
    type: crewType,
    species: row.result,
    stats: emptyStats(),
    xp: 0,
    upgradesBought: 0,
    equipment: [],
    sickBayTurns: 0,
    training: [],
    status: 'active',
  }
}

/** Perfil base de la fila (Reactions, Speed, Combat Skill, Toughness, Savvy); "As Baseline Human" hereda. */
export function rowProfile(row: TableRow, baseline?: TableRow): Character['stats'] | undefined {
  const src = row.fields?.reactions !== undefined ? row : baseline
  const f = src?.fields
  if (!f) return undefined
  const stats = emptyStats()
  for (const k of ['reactions', 'speed', 'combat', 'toughness', 'savvy'] as const) {
    const v = parseStat(f[k])
    if (Number.isNaN(v)) return undefined
    stats[k] = v
  }
  return stats
}

/**
 * Traduce los efectos de una fila a operaciones sobre la hoja.
 * `baseline` es la fila de Baseline Human (para "As Baseline Human").
 */
export function planEffects(
  effects: readonly EffectDef[],
  input: EffectInput,
  baseline?: TableRow,
): EffectPlan {
  const { row, sheet, choices, newId } = input
  const ops: SheetOp[] = []
  const missing: string[] = []
  const notes: string[] = []
  const needs = effectNeeds(effects, row)
  const insanity = sheet.settings.difficulty === 'insanity'

  let targetId: string | undefined
  let target: Character | undefined
  if (needs.target) {
    if (choices.target === NEW_CHARACTER && needs.target.allowNew) targetId = NEW_CHARACTER
    else {
      target = sheet.crew.find((c) => c.id === choices.target)
      if (target) targetId = target.id
      else missing.push('Elige el tripulante')
    }
  }
  for (const d of needs.dice) {
    const v = choices.dice?.[d.index]
    if (v === undefined || !Number.isInteger(v) || v < d.min || v > d.max)
      missing.push(`Tira ${d.rolled} (${d.label})`)
  }
  const jobEffect = effects.some((e) => e.type === 'job')
  const job = jobEffect ? sheet.jobs.find((j) => j.id === choices.job) : undefined
  if (jobEffect && !job) missing.push('Elige la oferta de trabajo (panel del paso)')
  if (needs.item && target && !target.equipment.some((i) => i.id === choices.item))
    missing.push(
      target.equipment.length ? `Elige el objeto de ${target.name}` : `${target.name} no lleva objetos`,
    )
  if (missing.length) return { ops: [], missing, notes }

  // Un perfil nuevo se crea primero: el resto de efectos puede apuntar a él.
  const profile = effects.find((e): e is Extract<EffectDef, { type: 'profile' }> => e.type === 'profile')
  if (targetId === NEW_CHARACTER) {
    const id = newId()
    const name = choices.name?.trim() || `Tripulante ${rosterOf(sheet).length + 1}`
    const c = newCharacter(id, name, row, profile?.crewType ?? 'human')
    const stats = rowProfile(row, baseline)
    if (stats) c.stats = stats
    ops.push({ op: 'addCharacter', character: c })
    targetId = id
  } else if (!targetId && needs.target) return { ops: [], missing: ['Elige el tripulante'], notes }

  effects.forEach((e, index) => {
    const amount = resolveAmount(amountOf(e, row), index, choices)
    const id = targetId!
    switch (e.type) {
      case 'credits':
        ops.push({ op: 'adjustCounter', counter: 'credits', amount: amount! })
        return
      case 'storyPoints':
        // En Insanity no se reciben puntos de historia (p.65).
        if (insanity && amount! > 0) notes.push('Insanity: no se reciben puntos de historia.')
        else ops.push({ op: 'adjustCounter', counter: 'storyPoints', amount: amount! })
        return
      case 'rumors':
        if (sheet.quest?.active)
          ops.push({
            op: 'setQuest',
            quest: { ...sheet.quest, questRumors: sheet.quest.questRumors + amount! },
          })
        else ops.push({ op: 'adjustCounter', counter: 'rumors', amount: amount! })
        return
      case 'debt':
      case 'hullDamage':
        if (!sheet.ship) notes.push(`Sin nave: se ignora ${LABELS[e.type]}.`)
        else ops.push({ op: 'adjustShip', field: e.type, amount: amount! })
        return
      case 'xp':
        if (target && isBot(target)) notes.push(`${target.name} es un Bot: no gana XP.`)
        else ops.push({ op: 'adjustCharacter', id, field: 'xp', amount: amount! })
        return
      case 'xpAll':
        for (const c of rosterOf(sheet))
          if (!isBot(c)) ops.push({ op: 'adjustCharacter', id: c.id, field: 'xp', amount: amount! })
        return
      case 'stat':
        ops.push({ op: 'adjustCharacter', id, field: e.stat, amount: e.amount })
        return
      case 'sickBay':
        ops.push({ op: 'adjustCharacter', id, field: 'sickBayTurns', amount: amount! })
        return
      case 'death':
        if (target && target.stats.luck > 0) {
          ops.push({ op: 'updateCharacter', id, patch: { stats: { luck: 0 } } })
          notes.push(`${target.name} tiene Luck: sobrevive y la pierde toda (p.121).`)
        } else ops.push({ op: 'updateCharacter', id, patch: { status: 'dead', isLeader: false } })
        return
      case 'damageItem':
        ops.push({ op: 'updateItem', itemId: choices.item!, patch: { damaged: true } })
        return
      case 'damageAllEquipment':
        for (const it of target?.equipment ?? [])
          if (!it.damaged) ops.push({ op: 'updateItem', itemId: it.id, patch: { damaged: true } })
        return
      case 'loseEquipment':
        for (const it of target?.equipment ?? []) ops.push({ op: 'removeItem', itemId: it.id })
        return
      case 'addRival':
        ops.push({
          op: 'addRival',
          rival: {
            id: newId(),
            name: '',
            enemyType: UNDETERMINED,
            worldId: sheet.currentWorldId ?? '',
            tracked: false,
          },
        })
        notes.push('Anota en la hoja el tipo de enemigo del Rival.')
        return
      case 'rivalType': {
        const pending = sheet.rivals.find((r) => r.enemyType === UNDETERMINED)
        if (pending) ops.push({ op: 'updateRival', id: pending.id, patch: { enemyType: row.result } })
        else
          ops.push({
            op: 'addRival',
            rival: {
              id: newId(),
              name: '',
              enemyType: row.result,
              worldId: sheet.currentWorldId ?? '',
              tracked: false,
            },
          })
        return
      }
      case 'job': {
        const { ops: jobOps, error } = jobPartOp(job!, e.part, row.result, sheet.turn, sheet)
        if (jobOps) ops.push(...jobOps)
        if (error) notes.push(`${error}: anótalo a mano en la oferta.`)
        return
      }
      case 'addPatron':
        ops.push({
          op: 'addPatron',
          patron: {
            id: newId(),
            type: UNDETERMINED,
            worldId: sheet.currentWorldId ?? '',
            persistent: false,
          },
        })
        return
      case 'addItem': {
        const item = { id: newId(), name: e.name ?? row.result, kind: e.kind, damaged: false }
        const to = choices.to && sheet.crew.some((c) => c.id === choices.to) ? choices.to : undefined
        ops.push({ op: 'addItem', item, ...(to ? { to } : {}) })
        return
      }
      case 'profile': {
        if (choices.target === NEW_CHARACTER) return // ya creado arriba
        const stats = rowProfile(row, baseline)
        ops.push({
          op: 'updateCharacter',
          id,
          patch: {
            species: row.result,
            type: e.crewType,
            ...(stats ? { stats: { ...stats, luck: target?.stats.luck ?? 0 } } : {}),
          },
        })
        return
      }
      case 'origin':
        ops.push({ op: 'updateCharacter', id, patch: { [e.field]: row.result } })
        return
      case 'worldTrait': {
        const world = sheet.worlds.find((w) => w.id === sheet.currentWorldId)
        if (!world) {
          ops.push({
            op: 'addWorld',
            world: {
              id: newId(),
              name: 'Mundo inicial',
              traits: [row.result],
              licence: 'none',
              invaded: false,
            },
            makeCurrent: true,
          })
          notes.push('No hay mundo actual: se anota uno. Cámbiale el nombre en Hoja → Mundos.')
        } else if (world.traits.includes(row.result))
          notes.push(`${world.name} ya tiene el rasgo ${row.result}.`)
        else {
          ops.push({
            op: 'updateWorld',
            id: world.id,
            patch: { traits: [...world.traits, row.result] },
          })
          if (world.traits.length)
            notes.push(
              `${world.name} ya tenía rasgos: si acabáis de llegar a otro mundo, anótalo antes en «Mundo de destino».`,
            )
        }
        return
      }
      case 'ship': {
        const hull = parseStat(row.fields?.hull)
        const traits = row.fields?.traits ? [String(row.fields.traits)] : []
        ops.push({
          op: 'setShip',
          ship: {
            name: sheet.ship?.name ?? '',
            type: row.result,
            hullMax: Number.isNaN(hull) ? 0 : hull,
            hullDamage: 0,
            debt: amount ?? 0,
            traits,
            components: [],
          },
        })
        return
      }
    }
  })
  return { ops, missing, notes }
}

/**
 * Tripulante propuesto para los efectos de una fila (el jugador puede cambiarlo):
 * perfil → uno nuevo; Background/Motivation/Class → el primero que aún no lo tiene;
 * si solo hay un tripulante, ese.
 */
export function defaultTarget(effects: readonly EffectDef[], sheet: CampaignSheet): string | undefined {
  if (effects.some((e) => e.type === 'profile')) return NEW_CHARACTER
  const roster = rosterOf(sheet)
  const origin = effects.find((e): e is Extract<EffectDef, { type: 'origin' }> => e.type === 'origin')
  if (origin) return roster.find((c) => !isBot(c) && !c[origin.field])?.id ?? roster[0]?.id
  return roster.length === 1 ? roster[0]!.id : undefined
}
