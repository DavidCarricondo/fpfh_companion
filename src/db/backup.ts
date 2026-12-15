/**
 * Copias de seguridad en JSON (spec §11.2): formato, validación con Zod y migraciones.
 *
 * Una campaña: `{ app: 'fpc', schemaVersion, exportedAt, campaign, turnProgress, log, battles }`.
 * Varias: `{ app: 'fpc', schemaVersion, exportedAt, campaigns: [{ campaign, turnProgress, log, battles }] }`.
 */
import { z } from 'zod'
import type { Battle, Campaign, CampaignData, LogEntry, TurnProgress } from '../store/types'
import { migrateBackupV1toV2, migrateBackupV2toV3, migrateBackupV3toV4 } from './migrations'

export const APP_ID = 'fpc'
/** Versión actual del esquema de datos. Subirla exige añadir `migrations[anterior]`. */
export const SCHEMA_VERSION = 4

export class BackupError extends Error {
  override name = 'BackupError'
}

// --- Esquemas ---------------------------------------------------------------------------------

const phase = z.enum(['creation', 'travel', 'world', 'battle-setup', 'battle', 'post-battle', 'end'])

const int = z.number().int()
const stats = z.object({
  reactions: int,
  speed: int,
  combat: int,
  toughness: int,
  savvy: int,
  luck: int,
})
const statId = z.enum(['reactions', 'speed', 'combat', 'toughness', 'savvy', 'luck'])
const item = z.object({
  id: z.string().min(1),
  name: z.string(),
  kind: z.enum(['weapon', 'gear', 'gadget', 'consumable', 'implant', 'ship-part']),
  damaged: z.boolean(),
  uses: int.optional(),
})
const character = z.object({
  id: z.string().min(1),
  name: z.string(),
  isLeader: z.boolean(),
  type: z.enum(['human', 'primary-alien', 'bot', 'strange']),
  species: z.string(),
  background: z.string().optional(),
  motivation: z.string().optional(),
  class: z.string().optional(),
  stats,
  xp: int.min(0),
  upgradesBought: int.min(0),
  botUpgrades: z.array(statId).optional(),
  equipment: z.array(item),
  sickBayTurns: int.min(0),
  training: z.array(z.string()),
  status: z.enum(['active', 'sick-bay', 'suspended', 'dead', 'left']),
  notes: z.string().optional(),
})
const jobPart = z.enum(['patron', 'dangerPay', 'timeFrame', 'benefits', 'hazards', 'conditions'])
const jobOffer = z.object({
  id: z.string().min(1),
  patronId: z.string().optional(),
  patronType: z.string(),
  patronName: z.string().optional(),
  worldId: z.string(),
  offeredTurn: int,
  deadlineTurn: int.optional(),
  dangerPay: int.min(0),
  payRollTwice: z.boolean().optional(),
  benefits: z.string().optional(),
  hazards: z.string().optional(),
  conditions: z.string().optional(),
  status: z.enum(['offered', 'accepted', 'rejected', 'done', 'failed', 'expired']),
  attempted: z.boolean().optional(),
  rolled: z.array(jobPart).optional(),
  resolvedTurn: int.optional(),
})

export const campaignSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  createdAt: z.string(),
  updatedAt: z.string(),
  schemaVersion: z.literal(3),
  turn: int.min(0),
  settings: z.object({
    crewSize: z.union([z.literal(4), z.literal(5), z.literal(6)]),
    difficulty: z.enum(['easy', 'normal', 'challenging', 'hardcore', 'insanity']),
    storyTrack: z.boolean(),
    victory: z.string().optional(),
    houseRules: z.string().optional(),
    battleEvents: z.boolean(),
    automation: z.boolean(),
  }),
  notes: z.string().optional(),
  archived: z.boolean().optional(),
  lastBackup: z.object({ turn: int, at: z.string() }).optional(),
  credits: int.min(0),
  storyPoints: int.min(0),
  crew: z.array(character),
  ship: z
    .object({
      name: z.string(),
      type: z.string(),
      hullMax: int.min(0),
      hullDamage: int.min(0),
      debt: int.min(0),
      traits: z.array(z.string()),
      components: z.array(z.string()),
    })
    .optional(),
  stash: z.array(item),
  currentWorldId: z.string().optional(),
  worlds: z.array(
    z.object({
      id: z.string().min(1),
      name: z.string(),
      traits: z.array(z.string()),
      licence: z.enum(['none', 'required', 'owned']),
      invaded: z.boolean(),
      notes: z.string().optional(),
    }),
  ),
  rivals: z.array(
    z.object({
      id: z.string().min(1),
      name: z.string(),
      enemyType: z.string(),
      worldId: z.string(),
      tracked: z.boolean(),
      notes: z.string().optional(),
    }),
  ),
  patrons: z.array(
    z.object({
      id: z.string().min(1),
      type: z.string(),
      worldId: z.string(),
      persistent: z.boolean(),
      name: z.string().optional(),
      benefit: z.string().optional(),
    }),
  ),
  jobs: z.array(jobOffer),
  rumors: int.min(0),
  quest: z
    .object({ active: z.boolean(), questRumors: int.min(0), finaleNext: z.boolean(), offWorld: z.boolean() })
    .optional(),
  invadedWorlds: z.array(z.object({ worldId: z.string(), warBonus: int })),
  starsOfTheStory: z.object({
    timeToGo: z.boolean(),
    lookedWorse: z.boolean(),
    mate: z.boolean(),
    luckyShot: z.boolean(),
    rainyDay: z.boolean(),
  }),
  flavor: z.object({ metThrough: z.string(), characterizedAs: z.string() }).optional(),
  victoryProgress: z.object({
    battlesWon: int.min(0).optional(),
    questsCompleted: int.min(0).optional(),
    uniqueKills: int.min(0).optional(),
  }),
})

const jsonPatch = z.object({
  op: z.enum(['add', 'remove', 'replace']),
  path: z.array(z.union([z.string(), z.number()])),
  value: z.unknown().optional(),
})

export const turnProgressSchema = z.object({
  campaignId: z.string().min(1),
  turn: z.number().int().min(0),
  checked: z.record(z.string(), z.array(z.boolean())),
  flags: z.record(z.string(), z.boolean()),
  tasks: z
    .record(
      z.string(),
      z.enum(['find-patron', 'train', 'trade', 'recruit', 'explore', 'track', 'repair', 'decoy']),
    )
    .optional(),
})

const statePatch = z.object({ forward: z.array(jsonPatch), inverse: z.array(jsonPatch) })

// --- Batallas (v3, spec §5.5) -----------------------------------------------------------------------

const aiCode = z.enum(['A', 'C', 'D', 'G', 'R', 'T', 'B'])
const profile = z.object({
  reactions: int.optional(),
  speed: int,
  combat: int,
  toughness: int,
  weapons: z.array(z.string()),
  save: int.optional(),
  luck: int.optional(),
  ai: aiCode.optional(),
})
const combatant = z.object({
  id: z.string().min(1),
  side: z.enum(['crew', 'enemy']),
  name: z.string(),
  role: z.enum(['specialist', 'lieutenant', 'unique']).optional(),
  refId: z.string().optional(),
  profile,
  rules: z.string().optional(),
  fearless: z.boolean().optional(),
  boss: z.boolean().optional(),
  feral: z.boolean().optional(),
  stuns: int.min(0),
  status: z.enum(['active', 'casualty', 'knocked-out', 'bailed', 'left-table']),
  outRound: int.optional(),
  killedBy: z.string().optional(),
  reactionDie: int.optional(),
  acts: z.enum(['quick', 'slow']).optional(),
  activated: z.boolean(),
  waiting: z.boolean().optional(),
})
const enemyType = z.object({
  tableId: z.string(),
  name: z.string(),
  ai: aiCode,
  panic: z.tuple([int, int]),
  numbers: int,
  speed: int,
  combat: int,
  toughness: int,
  weapons: z.string(),
  rules: z.string().optional(),
  seizeMod: int,
  fearless: z.boolean(),
  stubborn: z.boolean(),
  invasionThreat: z.boolean(),
  save: int.optional(),
})

export const battleSchema = z.object({
  id: z.string().min(1),
  campaignId: z.string().min(1),
  turn: int.min(0),
  createdAt: z.string(),
  kind: z.enum(['opportunity', 'patron', 'rival', 'quest', 'invasion']),
  stage: z.enum(['setup', 'rounds', 'done']),
  deployment: z.string().optional(),
  notableSight: z.string().optional(),
  objective: z.string().optional(),
  rivalAttack: z.string().optional(),
  rivalId: z.string().optional(),
  questFinale: z.boolean(),
  enemy: enemyType.optional(),
  forcePlan: z.object({
    count: int.optional(),
    weapon: z.string().optional(),
    specialistWeapon: z.string().optional(),
    uniques: z.array(z.string()),
  }),
  panicMod: int,
  enemies: z.array(combatant),
  crew: z.array(combatant),
  edge: int.optional(),
  initiative: z.object({ seized: z.boolean(), acted: z.array(z.string()) }).optional(),
  round: int.min(0),
  phase: z.enum(['initiative', 'reaction', 'quick', 'enemy', 'slow', 'end']),
  casualtiesThisRound: int.min(0),
  extraMoraleDice: int.min(0),
  stubbornUsed: z.boolean(),
  firstBloodBy: z.string().optional(),
  events: z.array(z.string()),
  objectiveDone: z.boolean(),
  sightTaken: z.boolean(),
  starsUsed: z.array(z.enum(['timeToGo', 'lookedWorse', 'mate', 'luckyShot', 'rainyDay'])),
  ended: z
    .enum([
      'enemy-cleared',
      'enemy-withdrew',
      'crew-out',
      'crew-left',
      'time-to-go',
      'brief-engagement',
      'manual',
    ])
    .optional(),
  result: z.object({ won: z.boolean(), heldTheField: z.boolean() }).optional(),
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
  check: z
    .object({
      id: z.string(),
      dice: z.array(z.number().int()),
      natural: z.number().int().optional(),
      total: z.number().int(),
      modifiers: z.array(z.object({ value: z.number().int(), label: z.string() })).optional(),
      success: z.boolean().optional(),
      source: z.enum(['manual', 'auto']),
    })
    .optional(),
  text: z.string(),
  note: z.string().optional(),
  undone: z.boolean().optional(),
  parentId: z.string().optional(),
  checkedSlot: z.object({ stepId: z.string(), slot: z.number().int().min(0) }).optional(),
  contentVersion: z.string().optional(),
  revert: z
    .union([
      z.object({ type: z.literal('turn'), from: z.number().int().min(0) }),
      z.object({ type: z.literal('flags'), before: z.record(z.string(), z.boolean().nullable()) }),
    ])
    .optional(),
  patch: statePatch.optional(),
  battleId: z.string().optional(),
  round: int.min(0).optional(),
  battlePatch: statePatch.optional(),
  minor: z.boolean().optional(),
  summary: z.boolean().optional(),
  manual: z.boolean().optional(),
})

const campaignDataSchema = z.object({
  campaign: campaignSchema,
  turnProgress: z.array(turnProgressSchema),
  log: z.array(logEntrySchema),
  battles: z.array(battleSchema).default([]),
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
export type _BattleMatches = Assert<Equals<z.infer<typeof battleSchema>, Battle>>

// --- Migraciones ------------------------------------------------------------------------------

type Raw = Record<string, unknown>

/** `migrations[n]` convierte una copia de la versión n a la n+1. Funciones puras. */
export const migrations: Readonly<Record<number, (raw: Raw) => Raw>> = {
  1: migrateBackupV1toV2,
  2: migrateBackupV2toV3,
  3: migrateBackupV3toV4,
}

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
    if (
      d.turnProgress.some((p) => p.campaignId !== id) ||
      d.log.some((e) => e.campaignId !== id) ||
      d.battles.some((b) => b.campaignId !== id)
    )
      throw new BackupError(`La copia de "${d.campaign.name}" mezcla datos de otra campaña.`)
    return { campaign: d.campaign, turnProgress: d.turnProgress, log: d.log, battles: d.battles }
  })
}

export function buildBackup(list: readonly CampaignData[], exportedAt: string): string {
  const head = { app: APP_ID, schemaVersion: SCHEMA_VERSION, exportedAt }
  const body = list.length === 1 ? { ...head, ...list[0]! } : { ...head, campaigns: list }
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
  // Batallas: id nuevo, y las entradas del diario y sus parches apuntan al nuevo.
  const battleIds = new Map(data.battles.map((b) => [b.id, newId()]))
  const repath = (p: { op: 'add' | 'remove' | 'replace'; path: (string | number)[]; value?: unknown }) => {
    const first = p.path[0]
    const mapped = typeof first === 'string' ? battleIds.get(first) : undefined
    return mapped ? { ...p, path: [mapped, ...p.path.slice(1)] } : p
  }
  const relog = log.map((e) => {
    if (!e.battleId) return e
    const bid = battleIds.get(e.battleId) ?? e.battleId
    return {
      ...e,
      battleId: bid,
      ...(e.battlePatch
        ? {
            battlePatch: {
              forward: e.battlePatch.forward.map(repath),
              inverse: e.battlePatch.inverse.map(repath),
            },
          }
        : {}),
    }
  })
  const { lastBackup: _lb, ...campaign } = data.campaign
  return {
    campaign: { ...campaign, id, name },
    turnProgress: data.turnProgress.map((p) => ({ ...p, campaignId: id })),
    log: relog,
    battles: data.battles.map((b) => ({ ...b, id: battleIds.get(b.id)!, campaignId: id })),
  }
}
