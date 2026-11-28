/**
 * Pantalla siempre encendida (spec §7 "Detalles para la mesa") con la Screen Wake Lock API.
 * El navegador suelta el bloqueo al ocultar la pestaña: se vuelve a pedir al volver.
 */
import { useEffect, useState } from 'react'

export type WakeLockStatus = 'off' | 'on' | 'unsupported' | 'error'

interface WakeLockLike {
  request(
    type: 'screen',
  ): Promise<{ release(): Promise<void>; addEventListener(t: 'release', f: () => void): void }>
}

export function useWakeLock(
  enabled: boolean,
  api: WakeLockLike | undefined = navigator.wakeLock,
): WakeLockStatus {
  const [status, setStatus] = useState<'off' | 'on' | 'error'>('off')

  useEffect(() => {
    if (!enabled || !api) return
    let sentinel: Awaited<ReturnType<WakeLockLike['request']>> | undefined
    let active = true
    const acquire = async () => {
      if (document.visibilityState !== 'visible') return
      try {
        const s = await api.request('screen')
        if (!active) {
          void s.release()
          return
        }
        sentinel = s
        setStatus('on')
        s.addEventListener('release', () => {
          if (active) setStatus('off')
        })
      } catch {
        if (active) setStatus('error')
      }
    }
    const onVisible = () => {
      if (document.visibilityState === 'visible') void acquire()
    }
    void acquire()
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      active = false
      document.removeEventListener('visibilitychange', onVisible)
      void sentinel?.release()
    }
  }, [enabled, api])

  if (!enabled) return 'off'
  if (!api) return 'unsupported'
  return status
}
