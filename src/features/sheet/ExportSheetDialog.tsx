/**
 * Descargar la hoja en Markdown, eligiendo qué secciones (por defecto, todas).
 */
import * as Dialog from '@radix-ui/react-dialog'
import { useState } from 'react'
import { ModalFrame } from '../../components/ModalFrame'
import { downloadText } from '../../lib/download'
import type { Campaign } from '../../store/types'
import { SHEET_SECTIONS, sheetFileName, sheetToMarkdown, type SheetSection } from './sheetMarkdown'

const ALL = () => new Set<SheetSection>(SHEET_SECTIONS.map((s) => s.id))

export function ExportSheetDialog({ campaign }: { campaign: Campaign }) {
  const [open, setOpen] = useState(false)
  const [picked, setPicked] = useState<Set<SheetSection>>(ALL)
  const toggle = (id: SheetSection, on: boolean) =>
    setPicked((prev) => {
      const next = new Set(prev)
      if (on) next.add(id)
      else next.delete(id)
      return next
    })
  const allOn = picked.size === SHEET_SECTIONS.length
  const download = () => {
    const now = new Date()
    downloadText(sheetFileName(campaign, now), sheetToMarkdown(campaign, picked, now))
    setOpen(false)
  }
  return (
    <Dialog.Root
      open={open}
      onOpenChange={(o) => {
        setOpen(o)
        if (o) setPicked(ALL())
      }}
    >
      <Dialog.Trigger className="btn-secondary">Descargar hoja</Dialog.Trigger>
      <ModalFrame title="Descargar hoja">
        <p className="text-sm text-slate-400">Un archivo Markdown con las secciones marcadas.</p>
        <fieldset className="space-y-1">
          <legend className="sr-only">Secciones</legend>
          {SHEET_SECTIONS.map((s) => (
            <label key={s.id} className="flex min-h-11 items-center gap-3">
              <input
                type="checkbox"
                className="size-5"
                checked={picked.has(s.id)}
                onChange={(e) => toggle(s.id, e.target.checked)}
              />
              {s.label}
            </label>
          ))}
        </fieldset>
        <div className="flex flex-wrap justify-end gap-2">
          <button
            type="button"
            className="btn-ghost mr-auto"
            onClick={() => setPicked(allOn ? new Set() : ALL())}
          >
            {allOn ? 'Desmarcar todo' : 'Marcar todo'}
          </button>
          <Dialog.Close className="btn-ghost">Cancelar</Dialog.Close>
          <button type="button" className="btn-primary" disabled={picked.size === 0} onClick={download}>
            Descargar
          </button>
        </div>
      </ModalFrame>
    </Dialog.Root>
  )
}
