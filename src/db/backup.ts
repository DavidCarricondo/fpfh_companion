/**
 * Copias de seguridad en JSON (spec §11.2): formato, validación con Zod y migraciones.
 *
 * Una campaña: `{ app: 'fpc', schemaVersion, exportedAt, campaign, turnProgress, log, battles }`.
 * Varias: `{ app: 'fpc', schemaVersion, exportedAt, campaigns: [{ campaign, turnProgress, log, battles }] }`.
 */
import { z } from 'zod'
import type { Campaign, CampaignData, LogEntry, TurnProgress } from '../store/types'

export const APP_ID = 'fpc'
/** Versión actual del esquema de datos. Subirla exige añadir `migrations[anterior]`. */
export const SCHEMA_VERSION = 1

export class BackupError extends Error {
  override name = 'BackupError'
}

// --- Esquemas ---------------------------------------------------------------------------------

const phase = z.enum(['creation', 'travel', 'world', 'battle-setup', 'battle', 'post-battle', 'end'])

export const campaignSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  createdAt: z.string(),
  updatedAt: z.string(),
  schemaVersion: z.literal(1),
  turn: z.number().int().min(0),
  settings: z.object({
    crewSize: z.union([z.literal(4), z.literal(5), z.literal(6)]),
    difficulty: z.enum(['easy', 'normal', 'challenging', 'hardcore', 'insanity']),
    storyTrack: z.boolean(),
    victory: z.string().optional(),
    houseRules: z.string().optional(),
    battleEvents: z.boolean(),
  }),
  notes: z.string().optional(),
  archived: z.boolean().optional(),
  lastBackup: z.object({ turn: z.number().int(), at: z.string() }).optional(),
})

export const turnProgressSchema = z.object({
  campaignId: z.string().min(1),
  turn: z.number().int().min(0),
  checked: z.record(z.string(), z.array(z.boolean())),
  flags: z.record(z.string(), z.boolean()),
})

export const logEntrySchema = z.object({
  id: z.string().min(1),
  campaignId: z.string().min(1),
  turn: z.number().int().min(0),
  phase: phase.optional(),
  stepId: z.string().optional(),
  at: z.string(),
  kind: z.enum(['roll', 'step-done', 'note', 'state-change', 'battle']),
  roll: z
    .object({
      tableId: z.string(),
      column: z.string().optional(),
      dice: z.array(z.number().int()),
      natural: z.number().int(),
      total: z.number().int(),
      modifiers: z.array(z.object({ value: z.number().int(), label: z.string() })).optional(),
      rowIndex: z.number().int().min(0),
      source: z.enum(['manual', 'auto']),
    })
    .optional(),
  text: z.string(),
  note: z.string().optional(),
  undone: z.boolean().optional(),
  parentId: z.string().optional(),
  checkedSlot: z.object({ stepId: z.string(), slot: z.number().int().min(0) }).optional(),
  contentVersion: z.string().optional(),
  revert: z.object({ type: z.literal('turn'), from: z.number().int().min(0) }).optional(),
})

const campaignDataSchema = z.object({
  campaign: campaignSchema,
  turnProgress: z.array(turnProgressSchema),
  log: z.array(logEntrySchema),
  battles: z.array(z.unknown()).default([]),
})

const header = { app: z.literal(APP_ID), schemaVersion: z.number().int(), exportedAt: z.string() }
export const backupSchema = z.union([
  z.object({ ...header, ...campaignDataSchema.shape }),
  z.object({ ...header, campaigns: z.array(campaignDataSchema) }),
])

// Comprobación en compilación: Zod ≡ tipos del store.
type Equals<A, B> = (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false
type Assert<T extends true> = T
export type _CampaignMatches = Assert<Equals<z.infer<typeof campaignSchema>, Campaign>>
export type _ProgressMatches = Assert<Equals<z.infer<typeof turnProgressSchema>, TurnProgress>>
export type _LogMatches = Assert<Equals<z.infer<typeof logEntrySchema>, LogEntry>>

// --- Migraciones ------------------------------------------------------------------------------

type Raw = Record<string, unknown>

/** `migrations[n]` convierte una copia de la versión n a la n+1. Funciones puras. */
export const migrations: Readonly<Record<number, (raw: Raw) => Raw>> = {}

export function migrate(
  raw: Raw,
  steps: Readonly<Record<number, (raw: Raw) => Raw>> = migrations,
  target = SCHEMA_VERSION,
): Raw {
  let version = raw.schemaVersion
  if (typeof version !== 'number' || !Number.isInteger(version))
    throw new BackupError('La copia no indica su versión (schemaVersion).')
  if (version > target)
    throw new BackupError(
      `La copia es de una versión más nueva de la app (${version}); actualiza la app antes de importarla.`,
    )
  let out = raw
  while (version < target) {
    const step = steps[version]
    if (!step) throw new BackupError(`No se puede migrar una copia de la versión ${version}.`)
    out = step(out)
    version++
    out = { ...out, schemaVersion: version }
  }
  return out
}

// --- Leer y escribir --------------------------------------------------------------------------

export function parseBackup(text: string): CampaignData[] {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    throw new BackupError('El archivo no es JSON válido.')
  }
  if (typeof raw !== 'object' || raw === null || (raw as Raw).app !== APP_ID)
    throw new BackupError('El archivo no es una copia de Five Parsecs Companion.')
  const r = backupSchema.safeParse(migrate(raw as Raw))
  if (!r.success) {
    const first = r.error.issues[0]
    throw new BackupError(
      `La copia no es válida${first ? ` (${first.path.join('.') || 'raíz'}: ${first.message})` : ''}.`,
    )
  }
  const list = 'campaigns' in r.data ? r.data.campaigns : [r.data]
  return list.map((d) => {
    const id = d.campaign.id
    if (d.turnProgress.some((p) => p.campaignId !== id) || d.log.some((e) => e.campaignId !== id))
      throw new BackupError(`La copia de "${d.campaign.name}" mezcla datos de otra campaña.`)
    return { campaign: d.campaign, turnProgress: d.turnProgress, log: d.log }
  })
}

export function buildBackup(list: readonly CampaignData[], exportedAt: string): string {
  const head = { app: APP_ID, schemaVersion: SCHEMA_VERSION, exportedAt }
  const entry = (d: CampaignData) => ({ ...d, battles: [] as unknown[] })
  const body = list.length === 1 ? { ...head, ...entry(list[0]!) } : { ...head, campaigns: list.map(entry) }
  return JSON.stringify(body, null, 2) + '\n'
}

/** "fpc-backup-nova-rest-2026-11-28.json" o "fpc-backup-todas-…" */
export function backupFileName(list: readonly CampaignData[], date: Date): string {
  const slug =
    list.length === 1
      ? list[0]!.campaign.name
          .toLowerCase()
          .normalize('NFD')
          .replace(/[̀-ͯ]/g, '')
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '') || 'campana'
      : 'todas'
  const pad = (n: number) => String(n).padStart(2, '0')
  return `fpc-backup-${slug}-${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}.json`
}

/** Copia con ids nuevos (para importar sin sustituir). Conserva el orden y el encadenado del diario. */
export function duplicateCampaign(data: CampaignData, newId: () => string, name: string): CampaignData {
  const id = newId()
  const ids = new Map<string, string>()
  const log = [...data.log]
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .map((e) => {
      const nid = newId()
      ids.set(e.id, nid)
      return { ...e, id: nid, campaignId: id }
    })
    .map((e) => (e.parentId ? { ...e, parentId: ids.get(e.parentId) ?? e.parentId } : e))
  const { lastBackup: _lb, ...campaign } = data.campaign
  return {
    campaign: { ...campaign, id, name },
    turnProgress: data.turnProgress.map((p) => ({ ...p, campaignId: id })),
    log,
  }
}
