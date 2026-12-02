/**
 * Ayudas del asistente de batalla (v3): etiquetas, columnas de las tablas del escenario, batalla
 * del turno y acciones con aviso de error.
 */
import { useState } from 'react'
import { steps } from '../../content'
import { BattleError, type Battle, type BattleAction, type MissionKind } from '../../engine/battle'
import { useAppStore } from '../../store/campaign'
import { useUiStore } from '../../store/ui'

export const MISSION_LABELS: Readonly<Record<MissionKind, string>> = {
  opportunity: 'Opportunity',
  patron: 'Patron',
  rival: 'Rival',
  quest: 'Quest',
  invasion: 'Invasion',
}

/** Columna de las tablas multicolumna del escenario (Opportunity/Patron · Rival · Quest). */
export function scenarioColumn(kind: MissionKind): string {
  return kind === 'rival' ? 'rival' : kind === 'quest' ? 'quest' : 'opportunity-patron'
}

/** Columna de Enemy Encounter Category. */
export function encounterColumn(kind: MissionKind): string {
  return kind === 'patron'
    ? 'patron'
    : kind === 'quest'
      ? 'quest'
      : kind === 'rival'
        ? 'unknown-rival'
        : 'opportunity'
}

export const stepById = (id: string) => steps.find((s) => s.id === id)

/** Última batalla abierta en este turno (la de en curso o la ya cerrada). */
export function useTurnBattle(campaignId: string, turn: number): Battle | undefined {
  return useAppStore((s) => {
    let found: Battle | undefined
    for (const b of Object.values(s.battles))
      if (b.campaignId === campaignId && b.turn === turn && (!found || b.id > found.id)) found = b
    return found
  })
}

/** Ejecuta una acción de batalla; si no tiene sentido, lo dice en un aviso en vez de romper. */
export function useBattleAct(battleId: string) {
  const battleAction = useAppStore((s) => s.battleAction)
  const showToast = useUiStore((s) => s.showToast)
  return (action: BattleAction): boolean => {
    try {
      battleAction(battleId, action)
      return true
    } catch (e) {
      if (e instanceof BattleError) {
        showToast({ text: e.message })
        return false
      }
      throw e
    }
  }
}

/** Estado local de un D6Pool que se vacía al cambiar `resetKey`. */
export function usePool(resetKey: string): [number[], (v: number[]) => void] {
  const [state, setState] = useState<{ key: string; dice: number[] }>({ key: resetKey, dice: [] })
  const dice = state.key === resetKey ? state.dice : []
  return [dice, (v) => setState({ key: resetKey, dice: v })]
}

/** Estado de una batalla en pocas letras (etiqueta de la pestaña del turno). */
export function battleStageShort(b: Battle | undefined): string {
  if (!b) return '—'
  if (b.stage === 'setup') return 'prep.'
  if (b.stage === 'rounds') return b.ended ? 'fin' : `R${b.round}`
  return '✓'
}

/** Estado de una batalla en una frase (registro de batallas). */
export function battleStageText(b: Battle): string {
  if (b.stage === 'setup') return 'En preparación'
  if (b.stage === 'rounds') return b.ended ? 'Terminada, sin cerrar' : `En curso: ronda ${b.round}`
  return 'Cerrada'
}
