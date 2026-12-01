/**
 * Estado de interfaz: no es estado de campaña, así que no pasa por el diario.
 */
import { create } from 'zustand'

export interface Toast {
  id: number
  text: string
  action?: { label: string; run: () => void }
}

/** Preferencias que se guardan en la tabla `settings` de Dexie. */
export interface UiPrefs {
  inapplicable: 'dim' | 'hide'
  lastTable: Record<string, string>
  theme: 'dark' | 'light'
  fontSize: 'normal' | 'large'
  /** Pantalla siempre encendida durante la sesión (Screen Wake Lock). */
  wakeLock: boolean
}

export const PREF_KEYS = ['inapplicable', 'lastTable', 'theme', 'fontSize', 'wakeLock'] as const

export const DEFAULT_PREFS: UiPrefs = {
  inapplicable: 'dim',
  lastTable: {},
  theme: 'dark',
  fontSize: 'normal',
  wakeLock: false,
}

/** Las preferencias guardadas pueden venir incompletas o de otra versión: solo se aceptan valores válidos. */
export function sanitizePrefs(raw: Partial<Record<keyof UiPrefs, unknown>>): UiPrefs {
  const lastTable =
    raw.lastTable && typeof raw.lastTable === 'object'
      ? Object.fromEntries(
          Object.entries(raw.lastTable as Record<string, unknown>).filter(
            (e): e is [string, string] => typeof e[1] === 'string',
          ),
        )
      : {}
  return {
    inapplicable: raw.inapplicable === 'hide' ? 'hide' : 'dim',
    lastTable,
    theme: raw.theme === 'light' ? 'light' : 'dark',
    fontSize: raw.fontSize === 'large' ? 'large' : 'normal',
    wakeLock: raw.wakeLock === true,
  }
}

export type StorageStatus = 'unknown' | 'granted' | 'denied' | 'unsupported'

export interface UiState extends UiPrefs {
  toast: Toast | null
  /** Paso activo por vista: clave `${campaignId}:${turn}:${tab}`. */
  activeStep: Record<string, string>
  /** Oferta de trabajo que se está generando, por campaña (paso «Generar cada oferta»). */
  activeJob: Record<string, string>
  /** Resultado de navigator.storage.persist() (§11.2). */
  storage: StorageStatus
  showToast(t: Omit<Toast, 'id'>): void
  hydratePrefs(prefs: Partial<UiPrefs>): void
  setStorage(status: StorageStatus): void
  dismissToast(id?: number): void
  setInapplicable(v: UiState['inapplicable']): void
  setActiveStep(viewKey: string, stepId: string): void
  setLastTable(stepId: string, tableId: string): void
  setActiveJob(campaignId: string, jobId: string): void
  setPref<K extends 'theme' | 'fontSize' | 'wakeLock'>(key: K, value: UiPrefs[K]): void
  resetPrefs(): void
}

let toastSeq = 0

export const useUiStore = create<UiState>()((set) => ({
  ...DEFAULT_PREFS,
  toast: null,
  activeStep: {},
  activeJob: {},
  storage: 'unknown',
  hydratePrefs: (prefs) => set(sanitizePrefs(prefs)),
  setPref: (key, value) => set({ [key]: value }),
  resetPrefs: () => set({ ...DEFAULT_PREFS, activeStep: {}, activeJob: {} }),
  setStorage: (storage) => set({ storage }),
  showToast: (t) => set({ toast: { ...t, id: ++toastSeq } }),
  dismissToast: (id) => set((s) => (id === undefined || s.toast?.id === id ? { toast: null } : s)),
  setInapplicable: (inapplicable) => set({ inapplicable }),
  setActiveStep: (viewKey, stepId) => set((s) => ({ activeStep: { ...s.activeStep, [viewKey]: stepId } })),
  setLastTable: (stepId, tableId) => set((s) => ({ lastTable: { ...s.lastTable, [stepId]: tableId } })),
  setActiveJob: (campaignId, jobId) => set((s) => ({ activeJob: { ...s.activeJob, [campaignId]: jobId } })),
}))

export const TOAST_MS = 8000
