/**
 * Campos editables de la hoja. Cada uno confirma un solo cambio (una entrada del diario):
 * los textos al salir del campo, los números al pulsar "Aplicar".
 */
import * as Popover from '@radix-ui/react-popover'
import { useState, type ReactNode } from 'react'

export function TextField({
  label,
  value,
  onCommit,
  placeholder,
  multiline,
  list,
  className = '',
}: {
  label: string
  value: string
  onCommit(value: string): void
  placeholder?: string
  multiline?: boolean
  /** Id de un `<datalist>` con sugerencias (solo una línea). */
  list?: string
  className?: string
}) {
  const [draft, setDraft] = useState(value)
  const [last, setLast] = useState(value)
  // Si el valor cambia desde fuera (deshacer), el borrador se pone al día.
  if (value !== last) {
    setLast(value)
    setDraft(value)
  }
  const commit = () => {
    if (draft.trim() !== value.trim()) onCommit(draft.trim())
  }
  const common = {
    'aria-label': label,
    value: draft,
    placeholder,
    onChange: (e: { target: { value: string } }) => setDraft(e.target.value),
    onBlur: commit,
  }
  return multiline ? (
    <textarea {...common} rows={2} className={`field w-full py-2 ${className}`} />
  ) : (
    <input
      {...common}
      list={list}
      onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
      className={`field ${className}`}
    />
  )
}

/** Número con editor emergente: −/+ y campo, un solo "Aplicar". */
export function NumberField({
  label,
  value,
  onCommit,
  format = String,
  min = 0,
  compact,
}: {
  label: string
  value: number
  onCommit(value: number): void
  format?: (n: number) => string
  min?: number
  compact?: boolean
}) {
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState(String(value))
  const parsed = Number(draft)
  const valid = draft.trim() !== '' && Number.isInteger(parsed) && parsed >= min
  const step = (d: number) => setDraft(String(Math.max(min, (Number.isInteger(parsed) ? parsed : value) + d)))
  return (
    <Popover.Root
      open={open}
      onOpenChange={(o) => {
        setOpen(o)
        if (o) setDraft(String(value))
      }}
    >
      <Popover.Trigger
        aria-label={`${label}: ${format(value)}`}
        className={`rounded-lg border border-slate-700 bg-slate-900 font-mono hover:bg-slate-800 ${
          compact ? 'min-h-11 min-w-11 px-2' : 'min-h-11 min-w-14 px-3 text-lg'
        }`}
      >
        {format(value)}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          sideOffset={6}
          className="z-50 space-y-2 rounded-xl border border-slate-700 bg-slate-950 p-3 shadow-xl"
        >
          <p className="text-sm text-slate-400">{label}</p>
          <form
            className="flex items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault()
              if (!valid) return
              if (parsed !== value) onCommit(parsed)
              setOpen(false)
            }}
          >
            <button
              type="button"
              className="key h-11 w-11 text-xl"
              aria-label="Restar 1"
              onClick={() => step(-1)}
            >
              −
            </button>
            <input
              aria-label={label}
              inputMode="numeric"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              className="field w-20 text-center font-mono"
            />
            <button
              type="button"
              className="key h-11 w-11 text-xl"
              aria-label="Sumar 1"
              onClick={() => step(1)}
            >
              +
            </button>
            <button type="submit" className="btn-primary" disabled={!valid}>
              Aplicar
            </button>
          </form>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  )
}

export function Toggle({
  label,
  checked,
  onChange,
  on = 'Sí',
  off = 'No',
}: {
  label: string
  checked: boolean
  onChange(value: boolean): void
  on?: string
  off?: string
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`min-h-11 min-w-16 rounded-full px-3 text-sm font-medium ${
        checked ? 'bg-accent-strong text-white' : 'bg-slate-800 text-slate-400'
      }`}
    >
      {checked ? on : off}
    </button>
  )
}

/** Lista de textos (rasgos, componentes, cursos) con quitar y añadir. */
export function ChipsField({
  label,
  values,
  onChange,
  suggestions = [],
}: {
  label: string
  values: readonly string[]
  onChange(values: string[]): void
  suggestions?: readonly string[]
}) {
  const [draft, setDraft] = useState('')
  const listId = `chips-${label.replace(/\W+/g, '-')}`
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1.5">
        {values.length === 0 && <span className="text-sm text-slate-500">—</span>}
        {values.map((v, i) => (
          <span key={`${v}-${i}`} className="chip gap-1 border-slate-700 pr-1">
            {v}
            <button
              type="button"
              aria-label={`Quitar ${v}`}
              className="btn-ghost min-h-9 px-2"
              onClick={() => onChange(values.filter((_, j) => j !== i))}
            >
              ✕
            </button>
          </span>
        ))}
      </div>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          if (!draft.trim()) return
          onChange([...values, draft.trim()])
          setDraft('')
        }}
      >
        <input
          aria-label={`Añadir a ${label}`}
          placeholder={`Añadir a ${label.toLowerCase()}…`}
          list={suggestions.length ? listId : undefined}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          className="field min-w-0 flex-1"
        />
        {suggestions.length > 0 && (
          <datalist id={listId}>
            {suggestions.map((s) => (
              <option key={s} value={s} />
            ))}
          </datalist>
        )}
        <button type="submit" className="btn-secondary" disabled={!draft.trim()}>
          Añadir
        </button>
      </form>
    </div>
  )
}

export function Card({
  title,
  children,
  actions,
}: {
  title: ReactNode
  children: ReactNode
  actions?: ReactNode
}) {
  return (
    <section className="space-y-3 rounded-xl border border-slate-800 p-4">
      <header className="flex flex-wrap items-center gap-2">
        <h3 className="mr-auto text-lg font-semibold">{title}</h3>
        {actions}
      </header>
      {children}
    </section>
  )
}

export function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <span className="min-w-32 text-sm text-slate-400">{label}</span>
      {children}
    </div>
  )
}
