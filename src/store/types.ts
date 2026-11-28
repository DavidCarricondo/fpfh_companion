/**
 * Tipos del estado de v1 (spec §5.3, §8.1 F1.2 y §11.1). Se persisten con Dexie (src/db).
 */
import type { Modifier } from '../engine/lookup'
import type { StepPhase } from '../engine/types'

export type Difficulty = 'easy' | 'normal' | 'challenging' | 'hardcore' | 'insanity'
export type CrewSize = 4 | 5 | 6

export interface CampaignSettings {
  crewSize: CrewSize
  difficulty: Difficulty
  storyTrack: boolean
  victory?: string
  houseRules?: string
  battleEvents: boolean
}

export interface Campaign {
  id: string
  name: string
  createdAt: string
  updatedAt: string
  schemaVersion: 1
  /** Turno de campaña actual. La creación (Parte 1) se guarda como turno 0. */
  turn: number
  settings: CampaignSettings
  notes?: string
  /** Archivada (F1.1): no aparece en la lista principal, pero se conserva entera. */
  archived?: boolean
  /** Última copia de seguridad exportada (para el recordatorio de §11.2). Metadato: no va al diario. */
  lastBackup?: { turn: number; at: string }
}

/** Turno 0 = creación de la campaña (Parte 1). */
export const CREATION_TURN = 0

export interface TurnProgress {
  campaignId: string
  turn: number
  /** Casillas marcadas por paso (una por tripulante, ronda o baja en los pasos repetibles). */
  checked: Record<string, boolean[]>
  flags: Record<string, boolean>
}

export interface LogRoll {
  tableId: string
  column?: string
  dice: number[]
  /** Total natural del dado, antes de modificadores. */
  natural: number
  /** Total con modificadores, limitado a la tabla (el que decide la fila). */
  total: number
  modifiers?: Modifier[]
  rowIndex: number
  source: 'manual' | 'auto'
}

export interface LogEntry {
  id: string
  campaignId: string
  turn: number
  /** Sin fase: tirada anotada desde la biblioteca de tablas, fuera del flujo. */
  phase?: StepPhase
  stepId?: string
  at: string
  kind: 'roll' | 'step-done' | 'note' | 'state-change' | 'battle'
  roll?: LogRoll
  text: string
  note?: string
  undone?: boolean
  /** Tirada encadenada: id de la tirada que la originó (F1.14). */
  parentId?: string
  /** Casilla que marcó esta entrada, para revertirla al deshacer (F1.16). */
  checkedSlot?: { stepId: string; slot: number }
  /** Versión del contenido con que se resolvió la tirada (§11.2). */
  contentVersion?: string
  /** Cambio de estado reversible: Nuevo turno (F1.7) vuelve al turno anterior. */
  revert?: { type: 'turn'; from: number }
}

/** Todo lo de una campaña: lo que va en una copia de seguridad (§11.2). Las batallas llegan en v3. */
export interface CampaignData {
  campaign: Campaign
  turnProgress: TurnProgress[]
  log: LogEntry[]
}
