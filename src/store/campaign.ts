/**
 * Store de campañas, progreso del turno y diario (spec §8.1). La persistencia en Dexie (src/db)
 * se engancha desde fuera: escucha los cambios de este store y los guarda.
 * Regla: todo cambio de estado pasa por una acción de aquí y escribe también en el diario.
 */
import { create } from 'zustand'
import { immer } from 'zustand/middleware/immer'
import { formatRollLine, type RollResolution } from '../engine/lookup'
import { contentVersion } from '../content'
import { carryOverFlags, nextFreeSlot, slotCount } from '../engine/steps'
import { emptySheet } from '../engine/campaign'
import { patchesOverlap, revertPatch } from '../engine/patches'
import { runOps, type SheetOp } from '../engine/sheet'
import type { TaskId } from '../engine/checks'
import { ulid } from '../lib/ulid'
import type { StepDef, StepPhase, TableDef } from '../engine/types'
import {
  CREATION_TURN,
  type Campaign,
  type CampaignData,
  type CampaignSettings,
  type LogCheck,
  type LogEntry,
  type TurnProgress,
} from './types'

export interface AppState {
  campaigns: Record<string, Campaign>
  /** Clave: `${campaignId}:${turn}` */
  progress: Record<string, TurnProgress>
  log: LogEntry[]
}

export interface ConfirmRollInput {
  campaignId: string
  turn: number
  phase?: StepPhase
  /** Paso desde el que se tiró; si se pasa `markStep`, se marca su siguiente casilla libre. */
  step?: StepDef
  markStep?: boolean
  table: TableDef
  resolution: RollResolution
  source: 'manual' | 'auto'
  note?: string
  parentId?: string
  /** v2: cambios de la hoja que produce el resultado (efectos de la fila). Se deshacen con la tirada. */
  ops?: readonly SheetOp[]
}

export interface ApplySheetInput {
  campaignId: string
  ops: readonly SheetOp[]
  /** Texto del diario; por defecto, las líneas que describen cada cambio. */
  text?: string
  /** Turno al que se anota (por defecto, el actual). */
  turn?: number
  phase?: StepPhase
  stepId?: string
  note?: string
}

export interface ConfirmCheckInput {
  campaignId: string
  turn: number
  phase?: StepPhase
  step?: StepDef
  /** Marca la siguiente casilla libre del paso. */
  markStep?: boolean
  check: LogCheck
  /** Línea del diario (fórmula y resultado). */
  text: string
  ops?: readonly SheetOp[]
  note?: string
}

export interface AppActions {
  createCampaign(input: { name: string; settings: CampaignSettings }): string
  renameCampaign(id: string, name: string): void
  setArchived(id: string, archived: boolean): void
  /** Notas libres de la campaña (F1.2). */
  setCampaignNotes(id: string, notes: string): void
  /** Borra todas las campañas (Ajustes → borrar datos). */
  deleteAll(): void
  deleteCampaign(id: string): void
  setStepSlot(input: { campaignId: string; turn: number; step: StepDef; slot: number; value: boolean }): void
  setFlag(input: { campaignId: string; turn: number; flag: string; label: string; value: boolean }): void
  /** Devuelve el id de la entrada creada. */
  confirmRoll(input: ConfirmRollInput): string
  /** Anota un check (v2) con su efecto en la hoja. Devuelve el id de la entrada. */
  confirmCheck(input: ConfirmCheckInput): string
  /** Tarea de un tripulante este turno (F2.14); null la quita. */
  setTask(input: {
    campaignId: string
    turn: number
    characterId: string
    task: TaskId | null
    label: string
  }): void
  addNote(input: { campaignId: string; turn: number; phase?: StepPhase; text: string }): string
  /**
   * Cambia la hoja de campaña (v2) con operaciones del motor y lo anota en el diario con su
   * parche para deshacerlo. Devuelve el id de la entrada, o undefined si nada cambió.
   */
  applySheet(input: ApplySheetInput): string | undefined
  setEntryNote(entryId: string, note: string): void
  /** Deshace una entrada (y sus tiradas encadenadas), revirtiendo la casilla que marcó. */
  undoEntry(entryId: string): void
  /** Cierra el turno y abre el siguiente (F1.7). Devuelve el id de la entrada del diario. */
  newTurn(campaignId: string): string | undefined
  /** Anota que se exportó una copia (metadato del recordatorio; no escribe en el diario). */
  recordBackup(campaignIds: readonly string[]): void
  /**
   * Importa una campaña de una copia. `replace` sustituye la que tenga el mismo id;
   * `add` la añade tal cual (el id no debe existir). Para duplicar, el llamador cambia antes los ids.
   */
  importCampaign(data: CampaignData, mode: 'add' | 'replace'): void
  /** Carga el estado guardado al arrancar. */
  hydrate(state: AppState): void
}

export type AppStore = AppState & AppActions

export const progressKey = (campaignId: string, turn: number) => `${campaignId}:${turn}`

export const emptyProgress = (campaignId: string, turn: number): TurnProgress => ({
  campaignId,
  turn,
  checked: {},
  flags: {},
})

export const initialState: AppState = { campaigns: {}, progress: {}, log: [] }

/** Inyectables para tests. */
export const env = {
  newId: (): string => ulid(),
  now: (): string => new Date().toISOString(),
}

/** El id es un ULID: ordenar por id es ordenar por creación. */
const byId = (a: LogEntry, b: LogEntry) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)

function slotLabel(step: StepDef, slot: number): string {
  if (!step.repeat) return ''
  const what = step.repeat === 'per-round' ? 'ronda' : step.repeat === 'per-crew' ? 'tripulante' : 'baja'
  return ` (${what} ${slot + 1})`
}

export const useAppStore = create<AppStore>()(
  immer((set, get) => {
    const ensureProgress = (s: AppState, campaignId: string, turn: number): TurnProgress => {
      const key = progressKey(campaignId, turn)
      return (s.progress[key] ??= emptyProgress(campaignId, turn))
    }
    const touch = (s: AppState, campaignId: string) => {
      const c = s.campaigns[campaignId]
      if (c) c.updatedAt = env.now()
    }
    const entry = (e: Omit<LogEntry, 'id' | 'at'>): LogEntry => ({ id: env.newId(), at: env.now(), ...e })

    return {
      ...initialState,

      createCampaign({ name, settings }) {
        const id = env.newId()
        const now = env.now()
        set((s) => {
          s.campaigns[id] = {
            id,
            name: name.trim(),
            createdAt: now,
            updatedAt: now,
            schemaVersion: 2,
            turn: 1,
            settings,
            ...emptySheet(),
          }
          ensureProgress(s, id, CREATION_TURN)
          ensureProgress(s, id, 1)
          s.log.push(
            entry({
              campaignId: id,
              turn: CREATION_TURN,
              phase: 'creation',
              kind: 'state-change',
              text: `Campaña creada: ${name.trim()}`,
            }),
          )
        })
        return id
      },

      renameCampaign(id, name) {
        set((s) => {
          const c = s.campaigns[id]
          if (!c || !name.trim() || c.name === name.trim()) return
          s.log.push(
            entry({
              campaignId: id,
              turn: c.turn,
              kind: 'state-change',
              text: `Campaña renombrada: ${c.name} → ${name.trim()}`,
            }),
          )
          c.name = name.trim()
          touch(s, id)
        })
      },

      setArchived(id, archived) {
        set((s) => {
          const c = s.campaigns[id]
          if (!c || Boolean(c.archived) === archived) return
          if (archived) c.archived = true
          else delete c.archived
          s.log.push(
            entry({
              campaignId: id,
              turn: c.turn,
              kind: 'state-change',
              text: archived ? 'Campaña archivada' : 'Campaña recuperada del archivo',
            }),
          )
          touch(s, id)
        })
      },

      setCampaignNotes(id, notes) {
        set((s) => {
          const c = s.campaigns[id]
          const clean = notes.trim()
          if (!c || (c.notes ?? '') === clean) return
          if (clean) c.notes = clean
          else delete c.notes
          s.log.push(
            entry({
              campaignId: id,
              turn: c.turn,
              kind: 'state-change',
              text: 'Notas de la campaña actualizadas',
            }),
          )
          touch(s, id)
        })
      },

      deleteAll() {
        set((s) => {
          s.campaigns = {}
          s.progress = {}
          s.log = []
        })
      },

      deleteCampaign(id) {
        set((s) => {
          delete s.campaigns[id]
          for (const key of Object.keys(s.progress))
            if (s.progress[key]!.campaignId === id) delete s.progress[key]
          s.log = s.log.filter((e) => e.campaignId !== id)
        })
      },

      setStepSlot({ campaignId, turn, step, slot, value }) {
        set((s) => {
          const p = ensureProgress(s, campaignId, turn)
          const slots = (p.checked[step.id] ??= [])
          if (Boolean(slots[slot]) === value) return
          slots[slot] = value
          if (value) {
            s.log.push(
              entry({
                campaignId,
                turn,
                phase: step.phase,
                stepId: step.id,
                kind: 'step-done',
                text: `Paso completado: ${step.title}${slotLabel(step, slot)}`,
                checkedSlot: { stepId: step.id, slot },
              }),
            )
          } else {
            // Desmarcar anula la entrada que marcó esa casilla (paso o tirada), si la hay.
            for (let i = s.log.length - 1; i >= 0; i--) {
              const e = s.log[i]!
              if (
                e.campaignId === campaignId &&
                e.turn === turn &&
                !e.undone &&
                e.checkedSlot?.stepId === step.id &&
                e.checkedSlot.slot === slot
              ) {
                if (e.kind === 'step-done') e.undone = true
                else delete e.checkedSlot
                break
              }
            }
          }
          touch(s, campaignId)
        })
      },

      setFlag({ campaignId, turn, flag, label, value }) {
        set((s) => {
          const p = ensureProgress(s, campaignId, turn)
          if (Boolean(p.flags[flag]) === value) return
          p.flags[flag] = value
          s.log.push(
            entry({
              campaignId,
              turn,
              kind: 'state-change',
              text: `${label} → ${value ? 'Sí' : 'No'}`,
            }),
          )
          touch(s, campaignId)
        })
      },

      confirmRoll(input) {
        const { campaignId, turn, step, table, resolution: res } = input
        const campaign = get().campaigns[campaignId]
        const applied = input.ops?.length && campaign ? runOps(campaign, input.ops) : undefined
        const changed = applied && applied.patch.forward.length > 0 ? applied : undefined
        const e = entry({
          campaignId,
          turn,
          ...(input.phase ? { phase: input.phase } : step ? { phase: step.phase } : {}),
          ...(step ? { stepId: step.id } : {}),
          kind: 'roll',
          roll: {
            tableId: table.id,
            ...(res.column !== undefined ? { column: res.column } : {}),
            dice: res.dice,
            natural: res.modified.natural,
            total: res.modified.total,
            ...(res.modified.modifiers.length ? { modifiers: res.modified.modifiers } : {}),
            rowIndex: res.match.rowIndex,
            source: input.source,
          },
          text: formatRollLine(table, res) + (changed ? ` — ${changed.lines.join(' · ')}` : ''),
          ...(input.note?.trim() ? { note: input.note.trim() } : {}),
          ...(input.parentId ? { parentId: input.parentId } : {}),
          contentVersion,
          ...(changed ? { patch: changed.patch } : {}),
        })
        set((s) => {
          if (changed) s.campaigns[campaignId] = { ...changed.next, updatedAt: env.now() }
          if (step && input.markStep) {
            const c = s.campaigns[campaignId]
            const p = ensureProgress(s, campaignId, turn)
            const ctx = { crewSize: c?.settings.crewSize ?? 6 }
            const slot = nextFreeSlot(step, p.checked, ctx)
            if (slot !== undefined && slot < slotCount(step, ctx)) {
              ;(p.checked[step.id] ??= [])[slot] = true
              e.checkedSlot = { stepId: step.id, slot }
            }
          }
          s.log.push(e)
          touch(s, campaignId)
        })
        return e.id
      },

      confirmCheck(input) {
        const { campaignId, turn, step } = input
        const campaign = get().campaigns[campaignId]
        const applied = input.ops?.length && campaign ? runOps(campaign, input.ops) : undefined
        const changed = applied && applied.patch.forward.length > 0 ? applied : undefined
        const e = entry({
          campaignId,
          turn,
          ...(input.phase ? { phase: input.phase } : step ? { phase: step.phase } : {}),
          ...(step ? { stepId: step.id } : {}),
          kind: 'roll',
          check: input.check,
          text: input.text + (changed ? ` — ${changed.lines.join(' · ')}` : ''),
          ...(input.note?.trim() ? { note: input.note.trim() } : {}),
          ...(changed ? { patch: changed.patch } : {}),
        })
        set((s) => {
          if (changed) s.campaigns[campaignId] = { ...changed.next, updatedAt: env.now() }
          if (step && input.markStep) {
            const c = s.campaigns[campaignId]
            const p = ensureProgress(s, campaignId, turn)
            const ctx = { crewSize: c?.settings.crewSize ?? 6 }
            const slot = nextFreeSlot(step, p.checked, ctx)
            if (slot !== undefined && slot < slotCount(step, ctx)) {
              ;(p.checked[step.id] ??= [])[slot] = true
              e.checkedSlot = { stepId: step.id, slot }
            }
          }
          s.log.push(e)
          touch(s, campaignId)
        })
        return e.id
      },

      setTask({ campaignId, turn, characterId, task, label }) {
        set((s) => {
          const p = ensureProgress(s, campaignId, turn)
          const current = p.tasks?.[characterId]
          if ((current ?? null) === task) return
          const tasks = { ...p.tasks }
          if (task) tasks[characterId] = task
          else delete tasks[characterId]
          p.tasks = tasks
          s.log.push(
            entry({
              campaignId,
              turn,
              phase: 'world',
              kind: 'state-change',
              text: label,
            }),
          )
          touch(s, campaignId)
        })
      },

      addNote({ campaignId, turn, phase, text }) {
        const e = entry({ campaignId, turn, ...(phase ? { phase } : {}), kind: 'note', text: text.trim() })
        set((s) => {
          s.log.push(e)
          touch(s, campaignId)
        })
        return e.id
      },

      applySheet(input) {
        const c = get().campaigns[input.campaignId]
        if (!c) return undefined
        const { next, patch, lines } = runOps(c, input.ops)
        if (patch.forward.length === 0) return undefined
        const e = entry({
          campaignId: c.id,
          turn: input.turn ?? c.turn,
          ...(input.phase ? { phase: input.phase } : {}),
          ...(input.stepId ? { stepId: input.stepId } : {}),
          kind: 'state-change',
          text: input.text ?? lines.join(' · '),
          ...(input.note?.trim() ? { note: input.note.trim() } : {}),
          patch,
        })
        set((s) => {
          s.campaigns[c.id] = { ...next, updatedAt: env.now() }
          s.log.push(e)
        })
        return e.id
      },

      setEntryNote(entryId, note) {
        set((s) => {
          const e = s.log.find((x) => x.id === entryId)
          if (!e) return
          if (note.trim()) e.note = note.trim()
          else delete e.note
          touch(s, e.campaignId)
        })
      },

      undoEntry(entryId) {
        const state = get()
        if (!state.log.some((e) => e.id === entryId && !e.undone)) return
        const ids = undoClosure(state, entryId)
        if (undoBlocker(state, ids)) return
        set((s) => {
          // De la más nueva a la más vieja: los parches se revierten en orden inverso.
          for (const e of [...s.log].reverse()) {
            if (!ids.has(e.id) || e.undone) continue
            if (e.revert) {
              const c = s.campaigns[e.campaignId]
              // Solo se puede volver atrás desde el turno que abrió esta entrada.
              if (!c || c.turn !== e.revert.from + 1) continue
              c.turn = e.revert.from
            }
            if (e.patch) {
              const c = s.campaigns[e.campaignId]
              if (c) revertPatch(c, e.patch)
            }
            e.undone = true
            if (e.checkedSlot) {
              const p = s.progress[progressKey(e.campaignId, e.turn)]
              const slots = p?.checked[e.checkedSlot.stepId]
              if (slots) slots[e.checkedSlot.slot] = false
            }
            touch(s, e.campaignId)
          }
        })
      },

      newTurn(campaignId) {
        const c = get().campaigns[campaignId]
        if (!c) return undefined
        const from = c.turn
        const to = from + 1
        const e = entry({
          campaignId,
          turn: to,
          kind: 'state-change',
          text: `Empieza el turno ${to}`,
          revert: { type: 'turn', from },
        })
        set((s) => {
          const prev = s.progress[progressKey(campaignId, from)]
          const next = ensureProgress(s, campaignId, to)
          next.flags = { ...carryOverFlags(prev?.flags ?? {}), ...next.flags }
          s.campaigns[campaignId]!.turn = to
          s.log.push(e)
          touch(s, campaignId)
        })
        return e.id
      },

      recordBackup(campaignIds) {
        const at = env.now()
        set((s) => {
          for (const id of campaignIds) {
            const c = s.campaigns[id]
            if (c) c.lastBackup = { turn: c.turn, at }
          }
        })
      },

      importCampaign(data, mode) {
        const id = data.campaign.id
        set((s) => {
          if (s.campaigns[id] && mode !== 'replace') throw new Error(`Ya existe una campaña con id ${id}`)
          for (const key of Object.keys(s.progress))
            if (s.progress[key]!.campaignId === id) delete s.progress[key]
          s.log = s.log.filter((e) => e.campaignId !== id)
          // Copia: el objeto recibido puede venir congelado y aquí se modifica.
          s.campaigns[id] = { ...data.campaign, updatedAt: env.now() }
          for (const p of data.turnProgress) s.progress[progressKey(id, p.turn)] = p
          s.log.push(...data.log)
          s.log.push(
            entry({
              campaignId: id,
              turn: data.campaign.turn,
              kind: 'state-change',
              text: `Campaña importada de una copia${mode === 'replace' ? ' (sustituye a la anterior)' : ''}`,
            }),
          )
          s.log.sort(byId)
        })
      },

      hydrate(state) {
        set((s) => {
          s.campaigns = state.campaigns
          s.progress = state.progress
          s.log = [...state.log].sort(byId)
        })
      },
    }
  }),
)

/** La entrada y sus tiradas encadenadas (deshacer una deshace las otras). */
export function undoClosure(state: AppState, entryId: string): Set<string> {
  const ids = new Set([entryId])
  let grew = true
  while (grew) {
    grew = false
    for (const e of state.log) {
      if (e.parentId && ids.has(e.parentId) && !ids.has(e.id)) {
        ids.add(e.id)
        grew = true
      }
    }
  }
  return ids
}

/**
 * Entrada posterior que impide deshacer `ids` porque cambió lo mismo de la hoja
 * (hay que deshacerla antes). undefined si se puede.
 */
export function undoBlocker(state: AppState, ids: ReadonlySet<string>): LogEntry | undefined {
  const patched = state.log.filter((e) => ids.has(e.id) && !e.undone && e.patch)
  if (patched.length === 0) return undefined
  const first = patched.reduce((a, b) => (a.id < b.id ? a : b)).id
  const campaignId = patched[0]!.campaignId
  return state.log.find(
    (later) =>
      later.campaignId === campaignId &&
      later.id > first &&
      !ids.has(later.id) &&
      !later.undone &&
      later.patch &&
      patched.some((e) => e.id < later.id && patchesOverlap(e.patch!, later.patch!)),
  )
}

/** ¿Se puede deshacer esta entrada ahora mismo? */
export function canUndo(state: AppState, e: LogEntry): boolean {
  if (e.undone) return false
  if (e.revert) return state.campaigns[e.campaignId]?.turn === e.revert.from + 1
  if (!(e.kind === 'roll' || e.kind === 'step-done' || e.kind === 'note' || e.patch)) return false
  return !undoBlocker(state, undoClosure(state, e.id))
}

/** Solo para tests. */
export function resetAppStore(): void {
  useAppStore.setState(initialState)
}
