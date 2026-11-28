import type { StorageStatus } from '../store/ui'

/**
 * Pide almacenamiento persistente (§11.2) para que el navegador no borre IndexedDB por falta de
 * espacio. Si ya estaba concedido, no vuelve a preguntar.
 */
export async function requestPersistentStorage(storage: StorageManager | undefined = navigator.storage) {
  if (!storage?.persist) return 'unsupported' satisfies StorageStatus
  try {
    if (await storage.persisted?.()) return 'granted' satisfies StorageStatus
    return ((await storage.persist()) ? 'granted' : 'denied') satisfies StorageStatus
  } catch {
    return 'denied' satisfies StorageStatus
  }
}
