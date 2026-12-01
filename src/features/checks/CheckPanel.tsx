/**
 * Panel de un check (F2.7–F2.8): fórmula ya rellena con el estado, opciones de la situación,
 * modificadores desactivables, dado, resultado y vista previa del cambio en la hoja.
 */
import { useState } from 'react'
import { DiceInput } from '../../components/DiceInput'
import { draftFromFaces, emptyDraft, readDraft, type DiceDraft } from '../../components/diceDraft'
import { formatPages } from '../../components/format'
import {
  formatCheckCalc,
  formatCheckLine,
  getCheck,
  resolveOptions,
  runCheck,
  type CheckContext,
  type CheckDef,
  type CheckResult,
  type CheckRoll,
  type OptionValue,
  type TaskId,
} from '../../engine/checks'
import { formatDice, rollDice, totalFromFaces, type DiceSpec, type Rng } from '../../engine/dice'
import { runOps } from '../../engine/sheet'
import type { StepDef } from '../../engine/types'
import { cryptoRng } from '../../lib/random'
import { ulid } from '../../lib/ulid'
import { useAppStore } from '../../store/campaign'
import type { Campaign } from '../../store/types'
import { useUiStore } from '../../store/ui'

/** Checks alternativos que se ofrecen en el mismo paso. */
const ALTERNATIVES: Readonly<Record<string, string[]>> = { licence: ['forge-licence'] }

interface Props {
  campaign: Campaign
  turn: number
  step: StepDef
  tasks?: Readonly<Record<string, TaskId>>
  flags: Readonly<Record<string, boolean>>
  rng?: Rng
  /** Opciones ya rellenas (p. ej. desde el asistente de batalla). */
  initialOptions?: Readonly<Record<string, OptionValue>>
  /** Se llama al confirmar, con el resultado anotado. */
  onConfirmed?(res: CheckResult): void
}

export function CheckPanel({
  campaign,
  turn,
  step,
  tasks,
  flags,
  rng = cryptoRng,
  initialOptions,
  onConfirmed,
}: Props) {
  const ids = [step.check!, ...(ALTERNATIVES[step.check!] ?? [])]
  const [current, setCurrent] = useState(ids[0]!)
  const def = getCheck(current)
  if (!def) return <p className="text-red-400">El check “{current}” no existe.</p>
  return (
    <div className="space-y-2">
      {ids.length > 1 && (
        <div role="radiogroup" aria-label="Check" className="flex flex-wrap gap-2">
          {ids.map((id) => (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={current === id}
              onClick={() => setCurrent(id)}
              className={`chip ${current === id ? 'border-sky-500 bg-sky-900/60 text-sky-100' : 'border-slate-700 text-slate-300'}`}
            >
              {getCheck(id)?.name}
            </button>
          ))}
        </div>
      )}
      <CheckView
        key={current}
        def={def}
        campaign={campaign}
        turn={turn}
        step={step}
        tasks={tasks}
        flags={flags}
        rng={rng}
        {...(initialOptions ? { initialOptions } : {})}
        {...(onConfirmed ? { onConfirmed } : {})}
      />
    </div>
  )
}

/** Ids provisionales para la vista previa (los reales se crean al confirmar). */
function previewIds(): () => string {
  let n = 0
  return () => `preview-${++n}`
}

const pick = <T,>(list: readonly T[], rng: Rng): T =>
  list[Math.min(list.length - 1, Math.floor(rng() * list.length))]!

function rollFromDraft(spec: DiceSpec, draft: DiceDraft): CheckRoll | undefined {
  const r = readDraft(spec, draft)
  if (r.kind !== 'ok') return undefined
  if (r.dice) return { dice: r.dice, natural: totalFromFaces(spec, r.dice) }
  return r.natural !== undefined ? { dice: [], natural: r.natural } : undefined
}

function CheckView({
  def,
  campaign,
  turn,
  step,
  tasks,
  flags,
  rng,
  initialOptions,
  onConfirmed,
}: Props & { def: CheckDef; rng: Rng }) {
  const confirmCheck = useAppStore((s) => s.confirmCheck)
  const undoEntry = useAppStore((s) => s.undoEntry)
  const showToast = useUiStore((s) => s.showToast)
  const [options, setOptions] = useState<Record<string, OptionValue>>(() => {
    // Opciones «al azar» (p. ej. el contacto que ofrece con 6+): la app propone una con el Rng.
    const out: Record<string, OptionValue> = { ...initialOptions }
    for (const o of def.options ?? []) {
      if (o.kind !== 'choice' || !o.random || out[o.id] !== undefined) continue
      const choices = o.choices({ sheet: campaign, options: out, flags, newId: previewIds() })
      if (choices.length) out[o.id] = pick(choices, rng).id
    }
    return out
  })
  const [disabled, setDisabled] = useState<Set<string>>(new Set())
  const [draftState, setDraftState] = useState<{ key: string; draft: DiceDraft; source: 'manual' | 'auto' }>()
  const [note, setNote] = useState('')
  const [confirmedId, setConfirmedId] = useState<string>()
  const confirmed = useAppStore((s) => !!confirmedId && s.log.some((e) => e.id === confirmedId && !e.undone))

  const ctx: CheckContext = {
    sheet: campaign,
    options,
    disabled,
    ...(tasks ? { tasks } : {}),
    flags,
    newId: previewIds(),
  }
  const resolved = resolveOptions(def, ctx)
  const spec = def.dice?.(resolved)
  const specKey = spec ? JSON.stringify(spec) : ''
  const draft = spec ? (draftState?.key === specKey ? draftState.draft : emptyDraft(spec)) : undefined
  const roll = spec && draft ? rollFromDraft(spec, draft) : undefined
  const res = runCheck(def, ctx, roll)

  const preview: { lines: string[]; error?: string } = (() => {
    if (!res.outcome?.ops?.length) return { lines: [] }
    try {
      return { lines: runOps(campaign, res.outcome.ops).lines }
    } catch (e) {
      return { lines: [], error: (e as Error).message }
    }
  })()

  const reset = () => {
    setConfirmedId(undefined)
    setNote('')
  }
  const setOption = (id: string, v: OptionValue) => {
    setOptions((o) => ({ ...o, [id]: v }))
    reset()
  }

  const confirm = () => {
    if (!res.outcome) return
    const real = runCheck(def, { ...ctx, newId: ulid }, roll)
    const id = confirmCheck({
      campaignId: campaign.id,
      turn,
      step,
      markStep: true,
      check: {
        id: def.id,
        dice: roll?.dice ?? [],
        ...(roll ? { natural: roll.natural } : {}),
        total: real.total!,
        ...(real.modifiers.some((m) => m.enabled)
          ? {
              modifiers: real.modifiers
                .filter((m) => m.enabled)
                .map((m) => ({ value: m.value, label: m.label })),
            }
          : {}),
        ...(real.outcome!.success !== undefined ? { success: real.outcome!.success } : {}),
        source: draftState?.source ?? 'manual',
      },
      text: formatCheckLine(def, real, roll),
      ...(real.outcome!.ops?.length ? { ops: real.outcome!.ops } : {}),
      note,
    })
    setConfirmedId(id)
    onConfirmed?.(real)
    showToast({
      text: `Anotado: ${def.name} → ${real.outcome!.label}`,
      action: { label: 'Deshacer', run: () => undoEntry(id) },
    })
  }

  return (
    <section
      aria-label={def.name}
      className="space-y-3 rounded-xl border border-violet-900 bg-violet-950/20 p-4"
    >
      <header className="space-y-1">
        <div className="flex flex-wrap items-baseline gap-x-3">
          <h2 className="text-xl font-semibold">{def.name}</h2>
          <span className="text-sm text-slate-400">
            {spec ? formatDice(spec) : 'Cálculo'} · {formatPages(def.page)}
          </span>
        </div>
        <p className="text-sm text-slate-300">{def.formula}</p>
      </header>

      {(def.options?.length ?? 0) > 0 && (
        <div className="space-y-2">
          {def.options!.map((o) => {
            const v = resolved.options[o.id]
            if (o.kind === 'toggle')
              return (
                <label key={o.id} className="flex min-h-11 items-center gap-3 text-sm">
                  <input
                    type="checkbox"
                    checked={v === true}
                    onChange={(e) => setOption(o.id, e.target.checked)}
                    className="size-5 accent-violet-500"
                  />
                  {o.label}
                </label>
              )
            if (o.kind === 'count') {
              const n = Number(v ?? 0)
              const min = o.min ?? -99
              const max = o.max ?? 99
              return (
                <div key={o.id} className="flex flex-wrap items-center gap-2 text-sm">
                  <span className="min-w-48">{o.label}</span>
                  <button
                    type="button"
                    className="key h-11 w-11 text-xl"
                    aria-label={`${o.label}: restar 1`}
                    disabled={n <= min}
                    onClick={() => setOption(o.id, n - 1)}
                  >
                    −
                  </button>
                  <output aria-label={o.label} className="w-10 text-center font-mono text-lg">
                    {n}
                  </output>
                  <button
                    type="button"
                    className="key h-11 w-11 text-xl"
                    aria-label={`${o.label}: sumar 1`}
                    disabled={n >= max}
                    onClick={() => setOption(o.id, n + 1)}
                  >
                    +
                  </button>
                </div>
              )
            }
            const choices = o.choices(resolved)
            if (o.random && choices.length === 0) return null
            return (
              <label key={o.id} className="flex flex-wrap items-center gap-2 text-sm">
                <span className="min-w-48">{o.label}</span>
                <select
                  aria-label={o.label}
                  value={typeof v === 'string' ? v : ''}
                  onChange={(e) => setOption(o.id, e.target.value || undefined)}
                  className="field"
                >
                  <option value="">—</option>
                  {choices.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </select>
                {o.random && choices.length > 1 && (
                  <button
                    type="button"
                    className="btn-ghost text-sm"
                    onClick={() => setOption(o.id, pick(choices, rng).id)}
                  >
                    Al azar
                  </button>
                )}
              </label>
            )
          })}
        </div>
      )}

      {res.modifiers.length > 0 && (
        <fieldset className="space-y-1">
          <legend className="text-sm text-slate-400">Modificadores (desmarca los que no apliquen)</legend>
          {res.modifiers.map((m) => (
            <label key={m.id} className="flex min-h-9 items-center gap-3 text-sm">
              <input
                type="checkbox"
                checked={m.enabled}
                onChange={(e) => {
                  const next = new Set(disabled)
                  if (e.target.checked) next.delete(m.id)
                  else next.add(m.id)
                  setDisabled(next)
                  reset()
                }}
                className="size-5 accent-violet-500"
              />
              <span className="w-10 text-right font-mono">
                {m.value >= 0 ? `+${m.value}` : `−${-m.value}`}
              </span>
              {m.label}
            </label>
          ))}
        </fieldset>
      )}

      {spec && draft && (
        <div className="flex flex-wrap items-start gap-4">
          <DiceInput
            spec={spec}
            value={draft}
            onChange={(d) => {
              setDraftState({ key: specKey, draft: d, source: 'manual' })
              reset()
            }}
          />
          <button
            type="button"
            className="btn-secondary"
            onClick={() => {
              setDraftState({
                key: specKey,
                draft: draftFromFaces(spec, rollDice(spec, rng).dice),
                source: 'auto',
              })
              reset()
            }}
          >
            Tirar por mí
          </button>
        </div>
      )}

      {res.missing.length > 0 ? (
        <p className="text-sm text-amber-300">Falta: {res.missing.join(' · ')}</p>
      ) : res.outcome ? (
        <article
          aria-label="Resultado del check"
          className="space-y-2 rounded-lg border border-slate-700 bg-slate-900 p-3"
        >
          <p className="font-mono text-sm text-slate-400">{formatCheckCalc(res, roll)}</p>
          <p
            className={`text-lg font-semibold ${
              res.outcome.success === true
                ? 'text-emerald-300'
                : res.outcome.success === false
                  ? 'text-red-300'
                  : 'text-slate-50'
            }`}
          >
            {res.outcome.label}
          </p>
          {res.outcome.notes?.map((n, i) => (
            <p key={i} className="text-sm text-slate-300">
              {n}
            </p>
          ))}
          {preview.lines.length > 0 && (
            <ul className="list-disc pl-5 text-sm text-emerald-100" aria-label="Cambios en la hoja">
              {preview.lines.map((l, i) => (
                <li key={i}>{l}</li>
              ))}
            </ul>
          )}
          {preview.error && <p className="text-sm text-red-400">{preview.error}</p>}
          <label className="block text-sm text-slate-400">
            Nota (opcional)
            <textarea
              value={note}
              disabled={confirmed}
              onChange={(e) => setNote(e.target.value)}
              rows={2}
              className="field mt-1 block w-full py-2"
            />
          </label>
          <button
            type="button"
            className="btn-primary w-full"
            disabled={confirmed || !!preview.error}
            onClick={confirm}
          >
            {confirmed ? '✓ Anotado en el diario' : 'Confirmar'}
          </button>
        </article>
      ) : (
        spec && (
          <p className="rounded-xl border border-dashed border-slate-700 p-3 text-slate-500">
            Escribe el dado para ver el resultado.
          </p>
        )
      )}
    </section>
  )
}
