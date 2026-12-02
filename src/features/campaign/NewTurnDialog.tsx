/**
 * Nuevo turno (F1.7): avisa de los pasos obligatorios sin marcar, sube el contador y reinicia
 * el checklist. Cada 3 turnos recuerda el +1 punto de historia.
 */
import * as Dialog from '@radix-ui/react-dialog'
import { useState } from 'react'
import { steps as allSteps } from '../../content'
import { phaseProgress, stepsForPhases } from '../../engine/steps'
import { useAppStore } from '../../store/campaign'
import type { Campaign } from '../../store/types'
import { useUiStore } from '../../store/ui'
import { useTurnFlags } from '../checklist/useTurnFlags'
import { TURN_TABS } from '../labels'
import { useTurnBattle } from '../battle/hooks'

export function NewTurnDialog({ campaign, onDone }: { campaign: Campaign; onDone?: () => void }) {
  const [open, setOpen] = useState(false)
  const { progress, flags } = useTurnFlags(campaign, campaign.turn)
  const newTurn = useAppStore((s) => s.newTurn)
  const undoEntry = useAppStore((s) => s.undoEntry)
  const showToast = useUiStore((s) => s.showToast)

  const battle = useTurnBattle(campaign.id, campaign.turn)
  const pending = TURN_TABS.map((tab) => {
    // La batalla la lleva el asistente: queda pendiente mientras no se cierre.
    if (tab.assistant) return { label: tab.label, text: battle?.stage === 'done' ? undefined : 'sin cerrar' }
    const p = phaseProgress(stepsForPhases(allSteps, tab.phases), flags, progress.checked, {
      crewSize: campaign.settings.crewSize,
    })
    const missing = p.total - p.done
    return { label: tab.label, text: missing ? `${missing} ${missing === 1 ? 'paso' : 'pasos'}` : undefined }
  }).filter((t) => t.text)
  const next = campaign.turn + 1

  const confirm = () => {
    const id = newTurn(campaign.id)
    setOpen(false)
    onDone?.()
    if (!id) return
    showToast({
      text:
        next % 3 === 0
          ? `Turno ${next}: +1 punto de historia (Your Reputation Develops).`
          : `Empieza el turno ${next}.`,
      action: { label: 'Deshacer', run: () => undoEntry(id) },
    })
  }

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger className="btn-primary">Nuevo turno</Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/60" />
        <Dialog.Content
          aria-describedby={undefined}
          className="fixed top-1/2 left-1/2 z-50 w-[min(30rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 space-y-4 rounded-xl border border-slate-700 bg-slate-950 p-5"
        >
          <Dialog.Title className="text-lg font-semibold">
            Cerrar el turno {campaign.turn} y empezar el {next}
          </Dialog.Title>
          {pending.length > 0 ? (
            <div className="space-y-2">
              <p className="text-amber-200">Queda por hacer:</p>
              <ul className="list-inside list-disc text-slate-300">
                {pending.map((t) => (
                  <li key={t.label}>
                    {t.label}: {t.text}
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <p className="text-slate-300">Todos los pasos obligatorios están marcados.</p>
          )}
          <p className="text-sm text-slate-400">
            El checklist empieza de cero. Se conservan las respuestas que describen la campaña (Rivales,
            Quest, deuda, casco, enfermería…).
          </p>
          <div className="flex justify-end gap-2">
            <Dialog.Close className="btn-ghost">Cancelar</Dialog.Close>
            <button type="button" className={pending.length ? 'btn-danger' : 'btn-primary'} onClick={confirm}>
              {pending.length ? 'Empezar igualmente' : 'Empezar turno'}
            </button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
