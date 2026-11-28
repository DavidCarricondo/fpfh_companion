/**
 * Importar una copia de seguridad (§11.2): valida, migra y, si la campaña ya existe,
 * pregunta si sustituirla o importarla como copia.
 */
import * as Dialog from '@radix-ui/react-dialog'
import { useRef, useState } from 'react'
import { BackupError, duplicateCampaign, parseBackup } from '../../db/backup'
import { env, useAppStore } from '../../store/campaign'
import type { CampaignData } from '../../store/types'
import { useUiStore } from '../../store/ui'

export function ImportButton() {
  const input = useRef<HTMLInputElement>(null)
  const [pending, setPending] = useState<CampaignData[]>([])
  const [imported, setImported] = useState(0)
  const showToast = useUiStore((s) => s.showToast)
  const conflict = pending[0]

  /** Importa las que no chocan y deja en cola las que sí. */
  const process = (list: CampaignData[], done: number) => {
    const { campaigns, importCampaign } = useAppStore.getState()
    let count = done
    const rest = [...list]
    while (rest.length && !campaigns[rest[0]!.campaign.id]) {
      importCampaign(rest.shift()!, 'add')
      count++
    }
    setPending(rest)
    setImported(count)
    if (rest.length === 0 && count > 0)
      showToast({ text: count === 1 ? 'Campaña importada.' : `${count} campañas importadas.` })
  }

  const onFile = async (file: File | undefined) => {
    if (!file) return
    try {
      process(parseBackup(await file.text()), 0)
    } catch (e) {
      showToast({ text: e instanceof BackupError ? e.message : 'No se pudo leer la copia.' })
    } finally {
      if (input.current) input.current.value = ''
    }
  }

  const resolve = (choice: 'replace' | 'duplicate' | 'skip') => {
    if (!conflict) return
    const { importCampaign } = useAppStore.getState()
    let done = imported
    if (choice === 'replace') {
      importCampaign(conflict, 'replace')
      done++
    } else if (choice === 'duplicate') {
      importCampaign(duplicateCampaign(conflict, env.newId, `${conflict.campaign.name} (copia)`), 'add')
      done++
    }
    process(pending.slice(1), done)
  }

  return (
    <>
      <button type="button" className="btn-secondary" onClick={() => input.current?.click()}>
        Importar copia
      </button>
      <input
        ref={input}
        type="file"
        accept="application/json,.json"
        aria-label="Archivo de copia de seguridad"
        className="hidden"
        onChange={(e) => void onFile(e.target.files?.[0])}
      />
      <Dialog.Root open={!!conflict} onOpenChange={(o) => !o && resolve('skip')}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-40 bg-black/60" />
          <Dialog.Content
            aria-describedby={undefined}
            className="fixed top-1/2 left-1/2 z-50 w-[min(32rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 space-y-4 rounded-xl border border-slate-700 bg-slate-950 p-5"
          >
            <Dialog.Title className="text-lg font-semibold">La campaña ya existe</Dialog.Title>
            <p className="text-slate-300">
              Ya tienes <strong>{conflict?.campaign.name}</strong>. ¿Sustituirla por la de la copia (turno{' '}
              {conflict?.campaign.turn}) o importarla como una campaña nueva?
            </p>
            <div className="flex flex-wrap justify-end gap-2">
              <button type="button" className="btn-ghost" onClick={() => resolve('skip')}>
                No importar
              </button>
              <button type="button" className="btn-secondary" onClick={() => resolve('duplicate')}>
                Importar como copia
              </button>
              <button type="button" className="btn-danger" onClick={() => resolve('replace')}>
                Sustituir
              </button>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  )
}
