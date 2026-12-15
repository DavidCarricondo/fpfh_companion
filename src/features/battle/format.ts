/**
 * Formato de fichas del asistente de batalla: perfil de una figura, perfil de un arma, ficha de IA.
 */
import { getTable } from '../../content'
import { AI_NAMES, type AiCode, type Battle, type Combatant } from '../../engine/battle'
import type { CampaignSheet, Item, JobOffer } from '../../engine/campaign'
import { battleStageText } from './hooks'
import { normalizeItemName } from '../../engine/reference'

export const STATUS_TEXT: Readonly<Record<Combatant['status'], string>> = {
  active: '',
  casualty: 'Baja',
  'knocked-out': 'Fuera de combate (3 aturdimientos)',
  bailed: 'Huyó',
  'left-table': 'Salió del campo',
}

export const EDGE_LABELS = ['', 'Norte', 'Este', 'Sur', 'Oeste'] as const

export function aiRow(ai: AiCode) {
  return getTable('enemy-ai')?.rows.find((r) => r.fields?.code === ai)
}

/** Perfil de un arma en la tabla Weapons (p.50), si está. */
export function weaponStats(name: string): string | undefined {
  const key = normalizeItemName(name)
  const row = getTable('weapons')?.rows.find((r) => normalizeItemName(r.result) === key)
  if (!row?.fields) return undefined
  const f = row.fields
  return `${f.range} · ${f.shots} disp. · Daño ${f.damage}${f.traits && f.traits !== '-' ? ` · ${f.traits}` : ''}`
}

const signed = (n: number) => (n >= 0 ? `+${n}` : `${n}`)

export function profileLine(c: Combatant): string {
  const p = c.profile
  return [
    p.reactions !== undefined ? `Reactions ${p.reactions}` : undefined,
    `Speed ${p.speed}"`,
    `Combat ${signed(p.combat)}`,
    `Toughness ${p.toughness}`,
    p.save ? `Save ${p.save}+` : undefined,
    p.luck ? `Luck ${p.luck}` : undefined,
    p.ai ? `IA ${AI_NAMES[p.ai]}` : undefined,
  ]
    .filter(Boolean)
    .join(' · ')
}

/** Equipo de un tripulante que no son armas (las armas ya van en su perfil de batalla). */
export function carriedItems(equipment: readonly Item[]): Item[] {
  return equipment.filter((i) => i.kind !== 'weapon' && i.kind !== 'ship-part')
}

/** Resultado de una batalla en pocas palabras (registro de batallas y Contactos). */
export function resultText(b: Battle): string {
  if (b.stage !== 'done' || !b.result) return battleStageText(b)
  const won = b.kind === 'rival' || b.kind === 'invasion' ? '' : b.result.won ? 'Ganada' : 'No ganada'
  return [won, b.result.heldTheField ? 'Held the Field' : 'sin mantener el campo'].filter(Boolean).join(' · ')
}

/** Trabajo de Patrón de una batalla: el cerrado en su turno o, si sigue en curso, el aceptado. */
export function jobOfBattle(sheet: Pick<CampaignSheet, 'jobs'>, b: Battle): JobOffer | undefined {
  if (b.kind !== 'patron') return undefined
  return (
    sheet.jobs.find((j) => (j.status === 'done' || j.status === 'failed') && j.resolvedTurn === b.turn) ??
    (b.stage !== 'done' ? sheet.jobs.find((j) => j.status === 'accepted') : undefined)
  )
}
