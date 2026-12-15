/**
 * Tipos del estado (spec §5.3, §5.4 y §11.1). Se persisten con Dexie (src/db).
 * La hoja de campaña (v2) se define en el motor: src/engine/campaign.ts.
 */
import type { Battle } from '../engine/battle'
import type { CampaignSheet } from '../engine/campaign'
import type { StatePatch } from '../engine/patches'
import type { TaskId } from '../engine/checks'
import type { Modifier } from '../engine/lookup'
import type { StepPhase } from '../engine/types'

export type { CampaignSettings, CrewSize, Difficulty } from '../engine/campaign'

export interface Campaign extends CampaignSheet {
  id: string
  name: string
  createdAt: string
  updatedAt: string
  schemaVersion: 3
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
  /** v2: tarea de cada tripulante este turno (F2.14). */
  tasks?: Record<string, TaskId>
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

/** Tirada de un check (v2, F2.7): sin tabla, con su fórmula y resultado. */
export interface LogCheck {
  id: string
  dice: number[]
  natural?: number
  total: number
  modifiers?: Modifier[]
  success?: boolean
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
  check?: LogCheck
  text: string
  note?: string
  undone?: boolean
  /** Tirada encadenada: id de la tirada que la originó (F1.14). */
  parentId?: string
  /** Casilla que marcó esta entrada, para revertirla al deshacer (F1.16). */
  checkedSlot?: { stepId: string; slot: number }
  /** Versión del contenido con que se resolvió la tirada (§11.2). */
  contentVersion?: string
  /**
   * Cambio de estado reversible: Nuevo turno (F1.7) vuelve al turno anterior; el cierre de una
   * batalla (v3) devuelve los flags del turno a como estaban.
   */
  revert?: { type: 'turn'; from: number } | { type: 'flags'; before: Record<string, boolean | null> }
  /** v2: parches del cambio aplicado a la campaña, para deshacerlo (F2.11). */
  patch?: StatePatch
  /** v3: batalla a la que pertenece la entrada y ronda en que ocurrió (0 = preparación). */
  battleId?: string
  round?: number
  /** v3: parches sobre las batallas (`battles[battleId]…`), para deshacer. */
  battlePatch?: StatePatch
  /** v3: entrada menor (activaciones, dados de Reacción…): solo se ve con la batalla desplegada. */
  minor?: boolean
  /** v3: entrada resumen de una batalla cerrada (F3.15). */
  summary?: boolean
  /** Edición a mano desde la Hoja (no un efecto de un paso o una tirada). */
  manual?: boolean
}

export type { Battle } from '../engine/battle'

/** Todo lo de una campaña: lo que va en una copia de seguridad (§11.2). */
export interface CampaignData {
  campaign: Campaign
  turnProgress: TurnProgress[]
  log: LogEntry[]
  battles: Battle[]
}
