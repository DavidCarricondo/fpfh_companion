/**
 * Diario agrupado por turno y fase (F1.18, F1.19). Cada batalla (v3, F3.15) es una sola entrada
 * resumen que se despliega por rondas.
 */
import { useState } from 'react'
import { canUndo, useAppStore } from '../../store/campaign'
import { CREATION_TURN, type LogEntry } from '../../store/types'
import { PHASE_LABELS } from '../labels'

/** Una batalla con todas sus entradas, en el sitio de la primera. */
interface BattleItem {
  battleId: string
  entries: LogEntry[]
}

type Item = LogEntry | BattleItem
const isBattle = (i: Item): i is BattleItem => 'battleId' in i && 'entries' in i
const firstOf = (i: Item): LogEntry => (isBattle(i) ? i.entries[0]! : i)

interface Group {
  turn: number
  phase: string
  entries: Item[]
}

/** Junta las entradas de cada batalla en un solo elemento. */
function collapseBattles(entries: readonly LogEntry[]): Item[] {
  const out: Item[] = []
  const battles = new Map<string, BattleItem>()
  for (const e of entries) {
    if (!e.battleId) {
      out.push(e)
      continue
    }
    const b = battles.get(e.battleId)
    if (b) b.entries.push(e)
    else {
      const item = { battleId: e.battleId, entries: [e] }
      battles.set(e.battleId, item)
      out.push(item)
    }
  }
  return out
}

function groupEntries(items: Item[]): Group[] {
  const out: Group[] = []
  for (const item of items) {
    const e = firstOf(item)
    const phase = e.manual ? 'Hoja' : e.phase ? PHASE_LABELS[e.phase] : 'General'
    const last = out[out.length - 1]
    if (last && last.turn === e.turn && last.phase === phase) last.entries.push(item)
    else out.push({ turn: e.turn, phase, entries: [item] })
  }
  return out
}

const time = (iso: string) =>
  new Date(iso).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })

interface Props {
  campaignId: string
  newestFirst?: boolean
  compact?: boolean
}

export function LogList({ campaignId, newestFirst = false, compact = false }: Props) {
  const all = useAppStore((s) => s.log)
  const entries = all.filter((e) => e.campaignId === campaignId)
  if (entries.length === 0) return <p className="text-sm text-slate-400">Aún no hay entradas.</p>
  const items = collapseBattles(entries)
  const groups = groupEntries(newestFirst ? items.reverse() : items)
  return (
    <div className="space-y-4">
      {groups.map((g, i) => (
        <section key={i} aria-label={`Turno ${g.turn} · ${g.phase}`}>
          <h3 className={`mb-1 font-semibold text-slate-300 ${compact ? 'text-xs' : 'text-sm'}`}>
            {g.turn === CREATION_TURN ? 'Creación' : `Turno ${g.turn} · ${g.phase}`}
          </h3>
          <ul className="space-y-1">
            {g.entries.map((e) =>
              isBattle(e) ? (
                <BattleLog key={e.battleId} item={e} compact={compact} />
              ) : (
                <LogItem key={e.id} entry={e} compact={compact} />
              ),
            )}
          </ul>
        </section>
      ))}
    </div>
  )
}

/** Batalla desplegable: resumen arriba y, dentro, las entradas por ronda. */
function BattleLog({ item, compact }: { item: BattleItem; compact: boolean }) {
  const live = item.entries.filter((e) => !e.undone)
  const summary = [...live].reverse().find((e) => e.summary)
  const discarded = live.at(-1)?.text === 'Batalla descartada'
  const lastRound = Math.max(0, ...live.map((e) => e.round ?? 0))
  const title = summary
    ? summary.text
    : discarded
      ? 'Batalla descartada'
      : lastRound > 0
        ? `Batalla en curso · ronda ${lastRound}`
        : 'Batalla en preparación'
  const rounds = new Map<number, LogEntry[]>()
  for (const e of item.entries) {
    const list = rounds.get(e.round ?? 0) ?? []
    list.push(e)
    rounds.set(e.round ?? 0, list)
  }
  return (
    <li className={`rounded-md border border-slate-800 px-2 py-1 ${compact ? 'text-xs' : 'text-sm'}`}>
      <details>
        <summary className="cursor-pointer font-medium text-slate-100">⚔ {title}</summary>
        <div className="mt-1 space-y-2">
          {[...rounds.entries()].map(([round, list]) => (
            <section key={round} aria-label={round === 0 ? 'Preparación' : `Ronda ${round}`}>
              <h4 className="text-xs font-semibold text-slate-400">
                {round === 0 ? 'Preparación' : `Ronda ${round}`}
              </h4>
              <ul className="space-y-0.5">
                {list.map((e) => (
                  <LogItem key={e.id} entry={e} compact={compact} />
                ))}
              </ul>
            </section>
          ))}
        </div>
      </details>
    </li>
  )
}

function LogItem({ entry: e, compact }: { entry: LogEntry; compact: boolean }) {
  const undoEntry = useAppStore((s) => s.undoEntry)
  const undoable = useAppStore((s) => canUndo(s, e))
  const setEntryNote = useAppStore((s) => s.setEntryNote)
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(e.note ?? '')
  // Las ediciones a mano de la Hoja no se atenúan: no las deja ningún paso, solo el jugador.
  const muted = (e.kind === 'state-change' && !e.manual) || e.kind === 'step-done' || e.minor

  return (
    <li
      className={`rounded-md px-2 py-1 ${e.parentId ? 'ml-4 border-l border-slate-700' : ''} ${
        compact ? 'text-xs' : 'text-sm'
      } ${e.undone ? 'text-slate-500 line-through' : muted ? 'text-slate-400' : 'text-slate-100'}`}
    >
      <div className="flex items-start gap-2">
        <span className="shrink-0 font-mono text-slate-500">{time(e.at)}</span>
        <span className="flex-1">
          {e.roll?.source === 'auto' && <span title="Tirada automática">🎲 </span>}
          {e.text}
        </span>
        {!e.undone && !compact && (
          <span className="flex shrink-0 gap-1">
            {e.kind !== 'note' && (
              <button
                type="button"
                className="btn-ghost min-h-9 px-2 text-xs"
                onClick={() => setEditing((v) => !v)}
              >
                Nota
              </button>
            )}
            {undoable && (
              <button
                type="button"
                className="btn-ghost min-h-9 px-2 text-xs"
                onClick={() => undoEntry(e.id)}
              >
                Deshacer
              </button>
            )}
          </span>
        )}
      </div>
      {e.note && !editing && <p className="mt-0.5 ml-12 text-slate-300 italic no-underline">“{e.note}”</p>}
      {editing && (
        <form
          className="mt-1 ml-12 flex gap-2"
          onSubmit={(ev) => {
            ev.preventDefault()
            setEntryNote(e.id, draft)
            setEditing(false)
          }}
        >
          <input
            aria-label="Nota de la entrada"
            value={draft}
            onChange={(ev) => setDraft(ev.target.value)}
            className="field flex-1"
          />
          <button type="submit" className="btn-secondary">
            Guardar
          </button>
        </form>
      )}
    </li>
  )
}
