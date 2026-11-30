/**
 * Piezas comunes del asistente de batalla (v3): caja de sección, deshacer la última acción y
 * entrada de dados de seis caras.
 */
import type { ReactNode } from 'react'
import { rollDie, type Rng } from '../../engine/dice'
import { cryptoRng } from '../../lib/random'
import { useAppStore } from '../../store/campaign'

/** Deshacer la última acción de la batalla (las batallas se deshacen como una pila). */
export function UndoLast({ battleId }: { battleId: string }) {
  const last = useAppStore((s) => {
    for (let i = s.log.length - 1; i >= 0; i--) {
      const e = s.log[i]!
      if (e.battleId === battleId && !e.undone && e.battlePatch) return e
    }
    return undefined
  })
  const undoEntry = useAppStore((s) => s.undoEntry)
  if (!last) return null
  return (
    <button
      type="button"
      className="btn-ghost text-sm"
      title={`Deshacer: ${last.text}`}
      onClick={() => undoEntry(last.id)}
    >
      ↶ Deshacer: <span className="max-w-56 truncate">{last.text}</span>
    </button>
  )
}

export function Box({ title, children, aside }: { title: string; children: ReactNode; aside?: ReactNode }) {
  return (
    <section aria-label={title} className="space-y-3 rounded-xl border border-slate-800 bg-slate-900/40 p-4">
      <header className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-semibold">{title}</h2>
        {aside}
      </header>
      {children}
    </section>
  )
}

/**
 * Dados de seis caras introducidos uno a uno (o tirados por la app). `count` fija cuántos
 * se esperan; sin él, se pueden añadir los que se quiera.
 */
export function D6Pool({
  label,
  value,
  onChange,
  count,
  rng = cryptoRng,
}: {
  label: string
  value: number[]
  onChange(v: number[]): void
  count?: number
  rng?: Rng
}) {
  const full = count !== undefined && value.length >= count
  return (
    <div className="space-y-2" role="group" aria-label={label}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm text-slate-400">{label}</span>
        {value.map((d, i) => (
          <span key={i} className="rounded-md border border-slate-600 px-2 py-1 font-mono text-lg">
            {d}
          </span>
        ))}
        {value.length > 0 && (
          <button
            type="button"
            className="btn-ghost min-h-9 text-sm"
            onClick={() => onChange(value.slice(0, -1))}
          >
            ⌫
          </button>
        )}
      </div>
      <div className="flex flex-wrap gap-1">
        {[1, 2, 3, 4, 5, 6].map((n) => (
          <button
            key={n}
            type="button"
            className="key h-11 w-11 text-xl"
            aria-label={`${label}: añadir ${n}`}
            disabled={full}
            onClick={() => onChange([...value, n])}
          >
            {n}
          </button>
        ))}
        <button
          type="button"
          className="btn-secondary text-sm"
          disabled={full || count === 0}
          onClick={() => {
            const n = (count ?? value.length + 1) - value.length
            onChange([...value, ...Array.from({ length: Math.max(1, n) }, () => rollDie(6, rng))])
          }}
        >
          Tirar por mí
        </button>
      </div>
    </div>
  )
}
