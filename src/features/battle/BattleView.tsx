/**
 * Asistente de batalla (spec §7 y §10), en la pestaña Batalla del turno: preparación, rondas y
 * cierre de la batalla del turno actual.
 */
import { useEffect, useState } from 'react'
import { MISSION_KINDS, type MissionKind } from '../../engine/battle'
import { acceptedJob } from '../../engine/campaign'
import { useAppStore } from '../../store/campaign'
import type { Campaign } from '../../store/types'
import { useTurnFlags } from '../checklist/useTurnFlags'
import { Box } from './common'
import { MISSION_LABELS, useTurnBattle } from './hooks'
import { RoundView } from './RoundView'
import { SetupView } from './SetupView'
import { CloseView, DoneView } from './SummaryView'

/** Tipo de misión que ya se intuye por las respuestas del turno (y el trabajo aceptado, con v2). */
function guessKind(flags: Readonly<Record<string, boolean>>, campaign: Campaign): MissionKind {
  if (flags['invasion-battle'] || flags.invaded) return 'invasion'
  if (flags['rival-battle']) return 'rival'
  if (flags['quest-battle']) return 'quest'
  if (flags['patron-job'] || (campaign.settings.automation && acceptedJob(campaign))) return 'patron'
  return 'opportunity'
}

export function BattleView({ campaign }: { campaign: Campaign }) {
  const battle = useTurnBattle(campaign.id, campaign.turn)
  const [another, setAnother] = useState(false)
  // Al cambiar de etapa (preparación → rondas → cierre), la pantalla nueva empieza arriba.
  const stage = `${battle?.id}:${battle?.stage}:${battle?.ended ?? ''}`
  useEffect(() => {
    document.querySelector('main')?.scrollTo?.({ top: 0 })
  }, [stage])
  if (!battle || (another && battle.stage === 'done'))
    return <StartBattle campaign={campaign} onStarted={() => setAnother(false)} />
  if (battle.stage === 'setup') return <SetupView key={battle.id} campaign={campaign} battle={battle} />
  if (battle.stage === 'rounds' && !battle.ended) return <RoundView campaign={campaign} battle={battle} />
  if (battle.stage === 'rounds') return <CloseView key={battle.ended} campaign={campaign} battle={battle} />
  return (
    <div className="space-y-4">
      <DoneView campaign={campaign} battle={battle} />
      <div className="mx-auto w-full max-w-3xl">
        <button type="button" className="btn-ghost text-sm" onClick={() => setAnother(true)}>
          Abrir otra batalla en este turno (p. ej. Raided al viajar)
        </button>
      </div>
    </div>
  )
}

function StartBattle({ campaign, onStarted }: { campaign: Campaign; onStarted(): void }) {
  const startBattle = useAppStore((s) => s.startBattle)
  const { flags } = useTurnFlags(campaign, campaign.turn)
  const [kind, setKind] = useState<MissionKind>(() => guessKind(flags, campaign))
  return (
    <div className="mx-auto w-full max-w-2xl">
      <Box title={`Batalla del turno ${campaign.turn}`}>
        <p className="text-sm text-slate-300">
          El asistente prepara el escenario, lleva las rondas (quién actúa, aturdimientos, bajas y moral) y
          deja la post-batalla planteada. Los disparos y los combates se tiran en la mesa.
        </p>
        <div role="radiogroup" aria-label="Tipo de misión" className="flex flex-wrap gap-2">
          {MISSION_KINDS.map((k) => (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={kind === k}
              onClick={() => setKind(k)}
              className={`chip ${kind === k ? 'border-sky-500 bg-sky-900/60 text-sky-100' : 'border-slate-700 text-slate-300'}`}
            >
              {MISSION_LABELS[k]}
            </button>
          ))}
        </div>
        <button
          type="button"
          className="btn-primary"
          onClick={() => {
            startBattle({ campaignId: campaign.id, turn: campaign.turn, kind })
            onStarted()
          }}
        >
          Preparar la batalla
        </button>
      </Box>
    </div>
  )
}
