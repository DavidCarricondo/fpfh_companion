import { buildBackup, backupFileName } from '../../db/backup'
import { downloadText } from '../../lib/download'
import { useAppStore } from '../../store/campaign'
import type { CampaignData } from '../../store/types'

/** Datos de una campaña tal como van en la copia. */
export function campaignData(campaignId: string): CampaignData | undefined {
  const s = useAppStore.getState()
  const campaign = s.campaigns[campaignId]
  if (!campaign) return undefined
  return {
    campaign,
    turnProgress: Object.values(s.progress)
      .filter((p) => p.campaignId === campaignId)
      .sort((a, b) => a.turn - b.turn),
    log: s.log.filter((e) => e.campaignId === campaignId),
    battles: Object.values(s.battles).filter((b) => b.campaignId === campaignId),
  }
}

/** Descarga la copia de seguridad de una o varias campañas y lo anota para el recordatorio. */
export function exportBackup(campaignIds: readonly string[]): void {
  const list = campaignIds.flatMap((id) => campaignData(id) ?? [])
  if (list.length === 0) return
  const now = new Date()
  downloadText(backupFileName(list, now), buildBackup(list, now.toISOString()), 'application/json')
  useAppStore.getState().recordBackup(list.map((d) => d.campaign.id))
}

/** Turnos de margen antes de recordar que hay que exportar (§11.2). */
export const BACKUP_REMINDER_TURNS = 5

export function needsBackup(turn: number, lastBackupTurn: number | undefined): boolean {
  return turn - (lastBackupTurn ?? 0) >= BACKUP_REMINDER_TURNS
}
