import { act, renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { useWakeLock } from './wakeLock'

function fakeApi(fail = false) {
  const listeners: (() => void)[] = []
  const release = vi.fn(async () => listeners.forEach((f) => f()))
  const request = vi.fn(async () => {
    if (fail) throw new Error('NotAllowedError')
    return { release, addEventListener: (_t: 'release', f: () => void) => listeners.push(f) }
  })
  return { api: { request }, request, release }
}

describe('useWakeLock', () => {
  it('apagado y sin soporte', () => {
    expect(renderHook(() => useWakeLock(false, fakeApi().api)).result.current).toBe('off')
    expect(renderHook(() => useWakeLock(true, undefined)).result.current).toBe('unsupported')
  })

  it('pide el bloqueo, lo suelta al desactivar y lo vuelve a pedir al volver a la pestaña', async () => {
    const { api, request, release } = fakeApi()
    const { result, rerender } = renderHook(({ on }) => useWakeLock(on, api), { initialProps: { on: true } })
    await act(async () => {})
    expect(result.current).toBe('on')
    expect(request).toHaveBeenCalledWith('screen')

    // El navegador lo suelta al ocultar la pestaña…
    await act(async () => {
      await release()
    })
    expect(result.current).toBe('off')
    // …y se vuelve a pedir al volver.
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    expect(request).toHaveBeenCalledTimes(2)
    expect(result.current).toBe('on')

    rerender({ on: false })
    await act(async () => {})
    expect(result.current).toBe('off')
  })

  it('si el navegador lo deniega, error', async () => {
    const { api } = fakeApi(true)
    const { result } = renderHook(() => useWakeLock(true, api))
    await act(async () => {})
    expect(result.current).toBe('error')
  })
})
