/**
 * Exportación de la hoja de campaña a Markdown, por secciones (las pestañas de la Hoja más
 * Recursos). Puro: recibe la fecha de exportación para que el resultado sea reproducible.
 */
import { getTable } from '../../content'
import { findItem } from '../../content/reference'
import { findVictoryCondition, victoryProgress } from '../../engine/automation'
import {
  isOpenJob,
  jobName,
  rosterOf,
  STARS,
  STAT_IDS,
  type Character,
  type Item,
  type VictoryCounter,
} from '../../engine/campaign'
import { jobDeadline, JOB_STATUS_LABELS } from '../../engine/jobs'
import { itemSummary } from '../../engine/reference'
import { formatStat, LICENCE_LABELS, STAR_LABELS, STAT_LABELS, VICTORY_LABELS } from '../../engine/sheet'
import type { Campaign } from '../../store/types'
import { exportFileName, formatDate } from '../log/markdown'
import { ITEM_KIND_LABELS, STATUS_LABELS, TYPE_LABELS } from './labels'

export type SheetSection = 'resources' | 'crew' | 'ship' | 'stash' | 'contacts' | 'worlds' | 'progress'

/** Secciones exportables, en el orden en que salen en el archivo. */
export const SHEET_SECTIONS: readonly { id: SheetSection; label: string }[] = [
  { id: 'resources', label: 'Recursos' },
  { id: 'crew', label: 'Tripulación' },
  { id: 'ship', label: 'Nave' },
  { id: 'stash', label: 'Stash' },
  { id: 'contacts', label: 'Contactos' },
  { id: 'worlds', label: 'Mundos' },
  { id: 'progress', label: 'Progreso' },
]

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

function quote(text: string): string[] {
  return text.split(/\r?\n/).map((line) => `> ${line}`)
}

function itemLine(it: Item): string {
  const ref = findItem(it.name)
  const summary = ref ? itemSummary(ref, getTable(ref.tableId)) : ''
  const uses = it.uses !== undefined ? ` · ${it.uses} usos` : ''
  return `- ${it.name}${it.damaged ? ' (dañado)' : ''} — ${ITEM_KIND_LABELS[it.kind]}${uses}${summary ? ` · ${summary}` : ''}`
}

function itemLines(items: readonly Item[]): string[] {
  return items.length ? items.map(itemLine) : ['_Sin objetos._']
}

function characterLines(c: Character, level: string): string[] {
  const status = STATUS_LABELS[c.status] + (c.sickBayTurns > 0 ? ` (${c.sickBayTurns} turnos)` : '')
  const out = [
    '',
    `${level} ${c.isLeader ? '★ ' : ''}${c.name || 'Sin nombre'}`,
    '',
    `${c.species} (${TYPE_LABELS[c.type]}) · ${status}${c.isLeader ? ' · Líder' : ''}`,
  ]
  const origin = (
    [
      ['Background', c.background],
      ['Motivation', c.motivation],
      ['Class', c.class],
    ] as const
  ).filter(([, v]) => v)
  if (origin.length) out.push('', ...origin.map(([k, v]) => `- ${k}: ${v}`))
  out.push(
    '',
    `| ${STAT_IDS.map((s) => STAT_LABELS[s]).join(' | ')} | XP |`,
    `|${' --- |'.repeat(STAT_IDS.length + 1)}`,
    `| ${STAT_IDS.map((s) => formatStat(s, c.stats[s])).join(' | ')} | ${c.xp} |`,
  )
  if (c.training.length) out.push('', `Advanced Training: ${c.training.join(', ')}`)
  if (c.upgradesBought) out.push('', `Mejoras compradas: ${c.upgradesBought}`)
  if (c.notes) out.push('', ...quote(c.notes))
  out.push('', '**Equipo**', '', ...itemLines(c.equipment))
  return out
}

function resources(c: Campaign): string[] {
  return [
    '## Recursos',
    '',
    `- Créditos: ${c.credits}`,
    `- Puntos de historia: ${c.storyPoints}`,
    `- Rumors: ${c.rumors}`,
  ]
}

function crew(c: Campaign): string[] {
  const roster = rosterOf(c)
  const gone = c.crew.filter((x) => !roster.includes(x))
  const out = [
    '## Tripulación',
    '',
    `${roster.length} en la tripulación (tamaño de campaña ${c.settings.crewSize})`,
  ]
  if (c.flavor && (c.flavor.metThrough || c.flavor.characterizedAs)) {
    out.push('')
    if (c.flavor.metThrough) out.push(`- We met through: ${c.flavor.metThrough}`)
    if (c.flavor.characterizedAs) out.push(`- We are best characterized as: ${c.flavor.characterizedAs}`)
  }
  for (const x of roster) out.push(...characterLines(x, '###'))
  if (gone.length) {
    out.push('', '### Bajas y marchados')
    for (const x of gone) out.push(...characterLines(x, '####'))
  }
  return out
}

function ship(c: Campaign): string[] {
  const s = c.ship
  if (!s) return ['## Nave', '', '_Sin nave._']
  const out = [
    '## Nave',
    '',
    `- Nombre: ${s.name || 'Sin nombre'}`,
    `- Tipo: ${s.type || '—'}`,
    `- Hull Points: ${s.hullMax - s.hullDamage} / ${s.hullMax}${s.hullDamage ? ` (daño ${s.hullDamage})` : ''}`,
    `- Deuda: ${s.debt}`,
  ]
  if (s.traits.length) out.push(`- Rasgos: ${s.traits.join(', ')}`)
  out.push('', '### Componentes', '')
  out.push(...(s.components.length ? s.components.map((x) => `- ${x}`) : ['_Sin componentes._']))
  return out
}

function stash(c: Campaign): string[] {
  return ['## Stash', '', ...itemLines(c.stash)]
}

function contacts(c: Campaign): string[] {
  const worldName = (id: string) => c.worlds.find((w) => w.id === id)?.name
  const where = (id: string) => (worldName(id) ? ` · ${worldName(id)}` : '')
  const out = ['## Contactos', '', `### Rivales (${c.rivals.length})`, '']
  if (c.rivals.length === 0) out.push('_Ninguno._')
  for (const r of c.rivals) {
    out.push(
      `- ${r.name || r.enemyType}${r.name ? ` — ${r.enemyType}` : ''}${where(r.worldId)}${r.tracked ? ' · Rastreado' : ''}`,
    )
    if (r.notes) out.push(...quote(r.notes).map((l) => `  ${l}`))
  }
  out.push('', `### Patrones (${c.patrons.length})`, '')
  if (c.patrons.length === 0) out.push('_Ninguno._')
  for (const p of c.patrons)
    out.push(
      `- ${p.name ? `${p.name} — ${p.type}` : p.type}${where(p.worldId)}${p.persistent ? ' · Persistent' : ''}${p.benefit ? ` · Benefit: ${p.benefit}` : ''}`,
    )
  const open = c.jobs.filter(isOpenJob)
  const closed = c.jobs.filter((j) => !isOpenJob(j))
  out.push('', `### Ofertas (${open.length})`, '')
  if (open.length === 0) out.push('_Ninguna abierta._')
  for (const j of open) {
    const parts = [
      JOB_STATUS_LABELS[j.status],
      worldName(j.worldId),
      jobDeadline(j, c.turn).label,
      `Danger Pay ${j.dangerPay}${j.payRollTwice ? ' (2 dados)' : ''}`,
      j.benefits && `Benefits: ${j.benefits}`,
      j.hazards && `Hazards: ${j.hazards}`,
      j.conditions && `Conditions: ${j.conditions}`,
    ].filter(Boolean)
    out.push(`- ${jobName(j)} · ${parts.join(' · ')}`)
  }
  if (closed.length) {
    out.push('', `### Historial de ofertas (${closed.length})`, '')
    for (const j of closed)
      out.push(
        `- Turno ${j.offeredTurn} · ${jobName(j)} · ${JOB_STATUS_LABELS[j.status]}${j.dangerPay ? ` · Danger Pay ${j.dangerPay}` : ''}`,
      )
  }
  return out
}

function worlds(c: Campaign): string[] {
  const out = ['## Mundos']
  if (c.worlds.length === 0) out.push('', '_Ningún mundo anotado._')
  for (const w of c.worlds) {
    const rivals = c.rivals.filter((r) => r.worldId === w.id).length
    const patrons = c.patrons.filter((p) => p.worldId === w.id).length
    out.push(
      '',
      `### ${w.name}${c.currentWorldId === w.id ? ' (mundo actual)' : ''}`,
      '',
      `- Licencia: ${LICENCE_LABELS[w.licence]}`,
      `- Invadido: ${w.invaded ? 'sí' : 'no'}`,
      `- Rasgos: ${w.traits.length ? w.traits.join(', ') : '—'}`,
      `- ${rivals} Rival${rivals === 1 ? '' : 'es'} · ${patrons} Patr${patrons === 1 ? 'ón' : 'ones'}`,
    )
    if (w.notes) out.push('', ...quote(w.notes))
  }
  return out
}

function progress(c: Campaign): string[] {
  const out = ['## Progreso', '', '### Condición de victoria', '']
  const known = findVictoryCondition(c.settings.victory)
  const vp = victoryProgress(c)
  out.push(`- Condición: ${c.settings.victory || 'Sin condición de victoria'}`)
  if (known && vp)
    out.push(`- Progreso: ${vp.value} / ${vp.condition.target}${vp.done ? ' · ¡Conseguida!' : ''}`)
  out.push(`- Turnos jugados: ${Math.max(0, c.turn - 1)}`)
  for (const k of Object.keys(VICTORY_LABELS) as VictoryCounter[])
    out.push(`- ${capitalize(VICTORY_LABELS[k])}: ${c.victoryProgress[k] ?? 0}`)
  out.push(`- Mejoras de personaje: ${c.crew.reduce((n, x) => n + x.upgradesBought, 0)}`)

  out.push('', '### Quest', '')
  const q = c.quest
  if (q?.active)
    out.push(
      `- Quest Rumors: ${q.questRumors}`,
      `- La próxima es la final: ${q.finaleNext ? 'sí' : 'no'}`,
      `- Sigue en otro mundo: ${q.offWorld ? 'sí' : 'no'}`,
    )
  else out.push('_Sin Quest activa._')

  if (c.invadedWorlds.length) {
    out.push('', '### Invasiones seguidas (Galactic War)', '')
    for (const iw of c.invadedWorlds)
      out.push(`- ${c.worlds.find((w) => w.id === iw.worldId)?.name ?? 'Mundo'}: bonus ${iw.warBonus}`)
  }

  if (c.settings.difficulty !== 'insanity') {
    out.push('', '### Stars of the Story', '')
    for (const s of STARS) out.push(`- ${STAR_LABELS[s]}: ${c.starsOfTheStory[s] ? 'usada' : 'disponible'}`)
  }
  return out
}

const RENDER: Record<SheetSection, (c: Campaign) => string[]> = {
  resources,
  crew,
  ship,
  stash,
  contacts,
  worlds,
  progress,
}

export function sheetToMarkdown(
  campaign: Campaign,
  sections: ReadonlySet<SheetSection>,
  exportedAt: Date,
): string {
  const lines = [
    `# ${campaign.name} — Hoja de campaña`,
    '',
    `_Exportado el ${formatDate(exportedAt)} · Turno ${campaign.turn} · Dificultad ${capitalize(campaign.settings.difficulty)}_`,
  ]
  for (const { id } of SHEET_SECTIONS) if (sections.has(id)) lines.push('', ...RENDER[id](campaign))
  return lines.join('\n') + '\n'
}

/** "hoja-nova-rest-2026-12-09.md" */
export function sheetFileName(campaign: Pick<Campaign, 'name'>, exportedAt: Date): string {
  return exportFileName('hoja', campaign, exportedAt)
}
