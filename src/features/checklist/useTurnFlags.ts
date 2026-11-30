import { steps as allSteps } from '../../content'
import { stateFlags } from '../../engine/automation'
import { derivedFlags, phaseProgress, stepsForPhases } from '../../engine/steps'
import type { StepPhase } from '../../engine/types'
import { emptyProgress, progressKey, useAppStore } from '../../store/campaign'
import type { Campaign } from '../../store/types'

/**
 * Progreso del turno y flags efectivos: manuales + derivados de ajustes y turno + (v2, con
 * automatismos) deducidos de la hoja de campaña y del diario del turno (un Find a Patron con
 * éxito abre las ofertas de trabajo), que mandan sobre lo marcado a mano.
 */
export function useTurnFlags(campaign: Campaign, turn: number) {
  const progress =
    useAppStore((s) => s.progress[progressKey(campaign.id, turn)]) ?? emptyProgress(campaign.id, turn)
  const patronFound = useAppStore((s) =>
    s.log.some(
      (e) =>
        e.campaignId === campaign.id &&
        e.turn === turn &&
        e.check?.id === 'find-patron' &&
        e.check.success &&
        !e.undone,
    ),
  )
  const flags = {
    ...progress.flags,
    ...derivedFlags({
      turn,
      storyTrack: campaign.settings.storyTrack,
      battleEvents: campaign.settings.battleEvents,
      hasVictoryCondition: !!campaign.settings.victory?.trim(),
    }),
    ...(campaign.settings.automation ? stateFlags(campaign, { patronFound }) : {}),
  }
  return { progress, flags }
}

export function useProgress(campaign: Campaign, turn: number, phases: readonly StepPhase[]) {
  const { progress, flags } = useTurnFlags(campaign, turn)
  return phaseProgress(stepsForPhases(allSteps, phases), flags, progress.checked, {
    crewSize: campaign.settings.crewSize,
  })
}
