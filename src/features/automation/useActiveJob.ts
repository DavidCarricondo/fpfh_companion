import { jobComplete, localJobs, type CampaignSheet, type JobOffer } from '../../engine/campaign'
import type { Campaign } from '../../store/types'
import { useUiStore } from '../../store/ui'

/** Ofertas que se pueden generar: las abiertas sin aceptar del mundo actual. */
export const generableJobs = (sheet: CampaignSheet) => localJobs(sheet).filter((j) => j.status === 'offered')

/** Oferta que se está generando: la elegida en el panel, o la primera incompleta (o la primera). */
export function useActiveJob(campaign: Campaign): JobOffer | undefined {
  const chosen = useUiStore((s) => s.activeJob[campaign.id])
  const jobs = generableJobs(campaign)
  return jobs.find((j) => j.id === chosen) ?? jobs.find((j) => !jobComplete(j)) ?? jobs[0]
}
