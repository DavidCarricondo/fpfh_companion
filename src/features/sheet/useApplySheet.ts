import { useAppStore, type ApplySheetInput } from '../../store/campaign'
import { useUiStore } from '../../store/ui'
import type { SheetOp } from '../../engine/sheet'
import type { Campaign } from '../../store/types'

/** Aplica operaciones a la hoja y muestra el aviso con Deshacer. */
export function useApplySheet(campaignId: string) {
  const applySheet = useAppStore((s) => s.applySheet)
  const undoEntry = useAppStore((s) => s.undoEntry)
  const showToast = useUiStore((s) => s.showToast)
  return (ops: SheetOp[], extra: Omit<ApplySheetInput, 'campaignId' | 'ops'> = {}) => {
    const id = applySheet({ campaignId, ops, ...extra })
    if (!id) return undefined
    const text = useAppStore.getState().log.find((e) => e.id === id)?.text ?? 'Hoja actualizada'
    showToast({ text, action: { label: 'Deshacer', run: () => undoEntry(id) } })
    return id
  }
}

/** ¿Lleva esta campaña la hoja? (v2 con automatismos, o con algo anotado a mano). */
export function usesSheet(c: Campaign): boolean {
  return c.settings.automation || c.crew.length > 0 || !!c.ship
}
