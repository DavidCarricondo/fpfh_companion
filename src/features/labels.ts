/**
 * Etiquetas de la interfaz (español) para grupos de tablas, fases y pestañas del turno.
 */
import type { StepPhase, TableGroup } from '../engine/types'
import type { StorageStatus } from '../store/ui'

export const GROUP_LABELS: Record<TableGroup, string> = {
  creation: 'Creación',
  equipment: 'Equipo',
  travel: 'Viaje',
  world: 'Mundo',
  battle: 'Batalla',
  enemies: 'Enemigos',
  'post-battle': 'Post-batalla',
  loot: 'Botín',
  campaign: 'Campaña',
}

export const PHASE_LABELS: Record<StepPhase, string> = {
  creation: 'Creación',
  travel: 'Viaje',
  world: 'Mundo',
  'battle-setup': 'Batalla',
  battle: 'Batalla',
  'post-battle': 'Post-batalla',
  end: 'Cierre',
}

export interface TurnTab {
  id: string
  label: string
  phases: StepPhase[]
  /** Flags que interesa preguntar en la pestaña aunque ningún paso de ella los use. */
  extraFlags?: string[]
  /** La pestaña es el asistente de batalla (v3), no una lista de pasos. */
  assistant?: true
}

export const TURN_TABS: readonly TurnTab[] = [
  { id: 'travel', label: 'Viaje', phases: ['travel'] },
  { id: 'world', label: 'Mundo', phases: ['world'] },
  // La batalla del turno la lleva el asistente (v3): los pasos 3A-3C son sus etapas, no casillas.
  { id: 'battle', label: 'Batalla', phases: ['battle-setup', 'battle'], assistant: true },
  { id: 'post', label: 'Post-batalla', phases: ['post-battle', 'end'] },
]

export const STORAGE_TEXT: Record<StorageStatus, string> = {
  unknown: 'Comprobando el almacenamiento…',
  granted: 'Almacenamiento persistente concedido: el navegador no borrará los datos por falta de espacio.',
  denied:
    'El navegador no ha concedido almacenamiento persistente: podría borrar los datos si le falta espacio. Exporta copias a menudo.',
  unsupported: 'Este navegador no permite pedir almacenamiento persistente. Exporta copias a menudo.',
}
