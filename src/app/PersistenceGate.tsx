/**
 * Arranque: carga lo guardado en IndexedDB antes de pintar la app y engancha el autoguardado.
 */
import { useEffect, useState, type ReactNode } from 'react'
import { getDb } from '../db/instance'
import { startPersistence } from '../db/persist'
import { requestPersistentStorage } from '../db/storage'
import { useUiStore } from '../store/ui'

type Status = { kind: 'loading' } | { kind: 'ready' } | { kind: 'error'; message: string }

export function PersistenceGate({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>({ kind: 'loading' })

  useEffect(() => {
    let cancelled = false
    let stop: (() => void) | undefined
    const onError = (e: unknown) => {
      console.error(e)
      useUiStore.getState().showToast({
        text: 'No se pudo guardar el último cambio. Exporta una copia de seguridad por si acaso.',
      })
    }
    // Escrituras pendientes en <html data-saving>: las pruebas e2e esperan a "false" antes de recargar.
    const onPending = (n: number) => {
      document.documentElement.dataset.saving = n > 0 ? 'true' : 'false'
    }
    onPending(0)
    startPersistence(getDb(), onError, onPending).then(
      (p) => {
        if (cancelled) p.stop()
        else {
          stop = () => p.stop()
          setStatus({ kind: 'ready' })
        }
      },
      (e: unknown) => {
        if (!cancelled) setStatus({ kind: 'error', message: e instanceof Error ? e.message : String(e) })
      },
    )
    void requestPersistentStorage().then((s) => useUiStore.getState().setStorage(s))
    return () => {
      cancelled = true
      stop?.()
    }
  }, [])

  if (status.kind === 'ready') return children
  return (
    <div className="flex h-full items-center justify-center bg-slate-950 p-6 text-slate-100">
      {status.kind === 'loading' ? (
        <p className="text-slate-400">Cargando campañas…</p>
      ) : (
        <div className="max-w-md space-y-3">
          <h1 className="text-xl font-semibold">No se pudo abrir el almacenamiento</h1>
          <p className="text-slate-300">{status.message}</p>
          <p className="text-slate-400">
            Puede pasar en una ventana privada o si el navegador bloquea el almacenamiento. Puedes seguir,
            pero los cambios no se guardarán.
          </p>
          <button type="button" className="btn-primary" onClick={() => setStatus({ kind: 'ready' })}>
            Seguir sin guardar
          </button>
        </div>
      )}
    </div>
  )
}
