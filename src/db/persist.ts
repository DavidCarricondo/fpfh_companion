/**
 * Autoguardado (spec §11.2, N1.3). El store es la fuente de verdad en memoria; aquí se escucha
 * cada cambio y se escribe en Dexie lo que cambió, todo en una sola transacción: si una acción
 * toca campaña, progreso y diario, se guardan las tres cosas o ninguna.
 *
 * Immer comparte la estructura: un objeto que no cambió conserva su referencia, así que el diff
 * es una comparación de referencias.
 */
import { progressKey, useAppStore, type AppState } from '../store/campaign'
import type { Campaign, LogEntry, TurnProgress } from '../store/types'
import { PREF_KEYS, useUiStore, type UiPrefs } from '../store/ui'
import type { FpcDb } from './db'

export interface Changes {
  campaigns: { put: Campaign[]; del: string[] }
  progress: { put: TurnProgress[]; del: [string, number][] }
  log: { put: LogEntry[]; del: string[] }
}

export function isEmpty(c: Changes): boolean {
  return (
    c.campaigns.put.length + c.campaigns.del.length + c.progress.put.length + c.progress.del.length === 0 &&
    c.log.put.length + c.log.del.length === 0
  )
}

export function diffState(prev: AppState, next: AppState): Changes {
  const ch: Changes = {
    campaigns: { put: [], del: [] },
    progress: { put: [], del: [] },
    log: { put: [], del: [] },
  }
  if (prev.campaigns !== next.campaigns) {
    for (const [id, c] of Object.entries(next.campaigns))
      if (prev.campaigns[id] !== c) ch.campaigns.put.push(c)
    for (const id of Object.keys(prev.campaigns)) if (!(id in next.campaigns)) ch.campaigns.del.push(id)
  }
  if (prev.progress !== next.progress) {
    for (const [key, p] of Object.entries(next.progress))
      if (prev.progress[key] !== p) ch.progress.put.push(p)
    for (const [key, p] of Object.entries(prev.progress))
      if (!(key in next.progress)) ch.progress.del.push([p.campaignId, p.turn])
  }
  if (prev.log !== next.log) {
    const before = new Map(prev.log.map((e) => [e.id, e]))
    for (const e of next.log) {
      if (before.get(e.id) !== e) ch.log.put.push(e)
      before.delete(e.id)
    }
    ch.log.del.push(...before.keys())
  }
  return ch
}

export async function writeChanges(db: FpcDb, ch: Changes): Promise<void> {
  if (isEmpty(ch)) return
  await db.transaction('rw', db.campaigns, db.turnProgress, db.log, async () => {
    if (ch.campaigns.del.length) await db.campaigns.bulkDelete(ch.campaigns.del)
    if (ch.progress.del.length) await db.turnProgress.bulkDelete(ch.progress.del)
    if (ch.log.del.length) await db.log.bulkDelete(ch.log.del)
    if (ch.campaigns.put.length) await db.campaigns.bulkPut(ch.campaigns.put)
    if (ch.progress.put.length) await db.turnProgress.bulkPut(ch.progress.put)
    if (ch.log.put.length) await db.log.bulkPut(ch.log.put)
  })
}

export async function loadState(db: FpcDb): Promise<AppState> {
  const [campaigns, progress, log] = await db.transaction('r', db.campaigns, db.turnProgress, db.log, () =>
    Promise.all([db.campaigns.toArray(), db.turnProgress.toArray(), db.log.toArray()]),
  )
  return {
    campaigns: Object.fromEntries(campaigns.map((c) => [c.id, c])),
    progress: Object.fromEntries(progress.map((p) => [progressKey(p.campaignId, p.turn), p])),
    log,
  }
}

const UI_KEY = 'ui'

export async function loadUiPrefs(db: FpcDb): Promise<Partial<UiPrefs>> {
  const row = await db.settings.get(UI_KEY)
  return row?.value && typeof row.value === 'object' ? (row.value as Partial<UiPrefs>) : {}
}

export interface Persistence {
  /** Deja de escuchar los stores. */
  stop(): void
  /** Espera a que terminen las escrituras pendientes. */
  flush(): Promise<void>
}

/** Carga lo guardado, lo vuelca en los stores y empieza a guardar cada cambio. */
export async function startPersistence(db: FpcDb, onError: (e: unknown) => void): Promise<Persistence> {
  const [state, prefs] = await Promise.all([loadState(db), loadUiPrefs(db)])
  useAppStore.getState().hydrate(state)
  useUiStore.getState().hydratePrefs(prefs)

  // Cola: las escrituras se aplican en el mismo orden que las acciones.
  let queue = Promise.resolve()
  const enqueue = (job: () => Promise<unknown>) => {
    queue = queue.then(job).then(
      () => undefined,
      (e: unknown) => onError(e),
    )
  }

  const unsubApp = useAppStore.subscribe((next, prev) => {
    const ch = diffState(prev, next)
    if (!isEmpty(ch)) enqueue(() => writeChanges(db, ch))
  })
  const unsubUi = useUiStore.subscribe((next, prev) => {
    if (PREF_KEYS.every((k) => next[k] === prev[k])) return
    const value = Object.fromEntries(PREF_KEYS.map((k) => [k, next[k]])) as unknown as UiPrefs
    enqueue(() => db.settings.put({ key: UI_KEY, value }))
  })
  return {
    stop() {
      unsubApp()
      unsubUi()
    },
    flush: () => queue,
  }
}
