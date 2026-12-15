/**
 * Trabajo de Patrón de la batalla (si la misión es de Patrón y hay un trabajo aceptado o cerrado en
 * su turno): sus términos a la vista durante la preparación, las rondas y el cierre.
 */
import { battleJob } from '../../engine/campaign'
import type { Battle } from '../../engine/battle'
import type { Campaign } from '../../store/types'
import { JobCard } from '../automation/JobTerms'

export function BattleJob({ campaign, battle }: { campaign: Campaign; battle: Battle }) {
  if (battle.kind !== 'patron') return null
  const job = battleJob(campaign, battle.turn)
  if (!job) return null
  return <JobCard job={job} turn={battle.turn} />
}
