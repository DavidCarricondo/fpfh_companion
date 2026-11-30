/**
 * Referencia de especies y equipo (spec §6, v2) a partir de las tablas de contenido.
 * Puro: recibe las tablas; `src/content/reference.ts` lo conecta con el contenido empaquetado.
 */
import { emptyStats, type CharacterType, type ItemKind, type Stats } from './campaign'
import type { TableDef, TableRow } from './types'

/** "+1" → 1, "4\"" → 4, "+0 (forever)" → 0, 3 → 3. NaN si no empieza por un número. */
export function parseStat(value: string | number | undefined): number {
  if (typeof value === 'number') return value
  const m = /^\s*([+\-−]?)\s*(\d+)/.exec(value ?? '')
  if (!m) return Number.NaN
  return (m[1] === '-' || m[1] === '−' ? -1 : 1) * Number(m[2])
}

export interface SpeciesProfile {
  species: string
  type: CharacterType
  stats: Stats
  detail?: string
  page?: number
  tableId: string
}

const PROFILE_FIELDS = ['reactions', 'speed', 'combat', 'toughness', 'savvy'] as const

function statsFromRow(row: TableRow): Stats | undefined {
  const f = row.fields
  if (!f) return undefined
  const stats = emptyStats()
  for (const k of PROFILE_FIELDS) {
    const v = parseStat(f[k])
    if (Number.isNaN(v)) return undefined
    stats[k] = v
  }
  return stats
}

/** Las filas sin perfil propio dicen "As Baseline Human" (o "Baseline Human", "Create as a Baseline Human"). */
const AS_BASELINE = /\bbaseline human\b/i

/**
 * Perfiles base de todas las especies jugables: Crew Type (Baseline Human, Bot),
 * Primary Alien y Strange Character (p.14-23).
 */
export function speciesProfiles(tables: readonly TableDef[]): SpeciesProfile[] {
  const byId = new Map(tables.map((t) => [t.id, t]))
  const crewType = byId.get('crew-type')
  const human = crewType?.rows.find((r) => r.result === 'Baseline Human')
  const humanStats = human && statsFromRow(human)
  const out: SpeciesProfile[] = []
  const add = (tableId: string, type: (row: TableRow) => CharacterType | undefined) => {
    const t = byId.get(tableId)
    for (const row of t?.rows ?? []) {
      const kind = type(row)
      if (!kind) continue
      const stats =
        statsFromRow(row) ??
        (humanStats && AS_BASELINE.test(row.detail ?? '') ? { ...humanStats } : undefined)
      if (!stats) continue
      out.push({
        species: row.result,
        type: kind,
        stats,
        ...(row.detail ? { detail: row.detail } : {}),
        ...(row.page !== undefined ? { page: row.page } : {}),
        tableId,
      })
    }
  }
  add('crew-type', (r) => (r.result === 'Baseline Human' ? 'human' : r.result === 'Bot' ? 'bot' : undefined))
  add('primary-alien', () => 'primary-alien')
  add('strange-character', () => 'strange')
  return out
}

/** Tablas de referencia de equipo y el tipo de objeto que corresponde a cada una. */
export const ITEM_TABLES: Readonly<Record<string, ItemKind>> = {
  weapons: 'weapon',
  'gun-mods': 'gear',
  'gun-sights': 'gear',
  'protective-devices': 'gear',
  'utility-devices': 'gear',
  consumables: 'consumable',
  implants: 'implant',
  'on-board-items': 'gadget',
}

/** "Hand Gun" ≡ "Handgun", "Dueling" ≡ "Duelling", sin mayúsculas ni signos. */
export function normalizeItemName(name: string): string {
  return name
    .toLowerCase()
    .replace(/duelling/g, 'dueling')
    .replace(/[^a-z0-9]/g, '')
}

export interface ItemRef {
  name: string
  kind: ItemKind
  tableId: string
  row: TableRow
}

export function itemReferences(tables: readonly TableDef[]): ItemRef[] {
  return tables.flatMap((t) => {
    const kind = ITEM_TABLES[t.id]
    return kind ? t.rows.map((row) => ({ name: row.result, kind, tableId: t.id, row })) : []
  })
}

export function findItemRef(refs: readonly ItemRef[], name: string): ItemRef | undefined {
  const key = normalizeItemName(name)
  return refs.find((r) => normalizeItemName(r.name) === key)
}

/** Resumen de una línea: 'Range 12" · Shots 1 · Damage 0 · Pistol' o el efecto. */
export function itemSummary(ref: ItemRef, table: TableDef | undefined): string {
  const f = ref.row.fields
  if (ref.tableId === 'weapons' && f) {
    const traits = f.traits && f.traits !== '-' ? ` · ${String(f.traits)}` : ''
    return `${String(f.range)} · Shots ${String(f.shots)} · Damage ${String(f.damage)}${traits}`
  }
  const prefix = f?.type ? `${String(f.type)}: ` : ''
  return `${prefix}${ref.row.detail ?? table?.name ?? ''}`
}
