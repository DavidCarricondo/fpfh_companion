/**
 * Efectos de la fila sobre la hoja (F2.9): qué falta por elegir y vista previa exacta del cambio.
 * Nada se aplica hasta Confirmar; se puede desmarcar "Aplicar a la hoja" para anotarlo a mano.
 */
import { rollDice, type Rng } from '../../engine/dice'
import { rosterOf } from '../../engine/campaign'
import { NEW_CHARACTER, type EffectChoices, type EffectNeeds, type EffectPlan } from '../../engine/effects'
import { runOps } from '../../engine/sheet'
import type { Campaign } from '../../store/types'

interface Props {
  campaign: Campaign
  needs: EffectNeeds
  plan: EffectPlan
  choices: EffectChoices
  onChoices(c: EffectChoices): void
  enabled: boolean
  onEnabled(v: boolean): void
  disabled: boolean
  rng: Rng
}

export function EffectsBox({
  campaign,
  needs,
  plan,
  choices,
  onChoices,
  enabled,
  onEnabled,
  disabled,
  rng,
}: Props) {
  const roster = rosterOf(campaign)
  const target = campaign.crew.find((c) => c.id === choices.target)
  const set = (patch: Partial<EffectChoices>) => onChoices({ ...choices, ...patch })
  let preview: string[] = []
  let error: string | undefined
  if (enabled && plan.missing.length === 0) {
    try {
      preview = runOps(campaign, plan.ops).lines
    } catch (e) {
      error = (e as Error).message
    }
  }
  return (
    <fieldset
      disabled={disabled}
      className="space-y-2 rounded-lg border border-emerald-900 bg-emerald-950/30 p-3"
      aria-label="Efectos en la hoja"
    >
      <label className="flex min-h-11 items-center gap-3 text-sm font-medium text-emerald-200">
        <input
          type="checkbox"
          checked={enabled}
          onChange={(e) => onEnabled(e.target.checked)}
          className="size-5 accent-emerald-500"
        />
        Aplicar a la hoja
      </label>
      {enabled && (
        <div className="space-y-2">
          {needs.target && (
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Tripulante afectado"
                value={choices.target ?? ''}
                onChange={(e) => set({ target: e.target.value || undefined, item: undefined })}
                className="field"
              >
                <option value="">¿A quién afecta?</option>
                {needs.target.allowNew && <option value={NEW_CHARACTER}>Nuevo tripulante</option>}
                {roster.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              {choices.target === NEW_CHARACTER && (
                <input
                  aria-label="Nombre del tripulante nuevo"
                  placeholder={`Tripulante ${roster.length + 1}`}
                  value={choices.name ?? ''}
                  onChange={(e) => set({ name: e.target.value })}
                  className="field min-w-0 flex-1"
                />
              )}
            </div>
          )}
          {needs.item && target && target.equipment.length > 0 && (
            <select
              aria-label="Objeto afectado"
              value={choices.item ?? ''}
              onChange={(e) => set({ item: e.target.value || undefined })}
              className="field"
            >
              <option value="">¿Qué objeto? (tíralo al azar)</option>
              {target.equipment.map((it) => (
                <option key={it.id} value={it.id}>
                  {it.name}
                  {it.damaged ? ' (dañado)' : ''}
                </option>
              ))}
            </select>
          )}
          {needs.itemDestination && (
            <select
              aria-label="Destino del objeto"
              value={choices.to ?? ''}
              onChange={(e) => set({ to: e.target.value || undefined })}
              className="field"
            >
              <option value="">Al Stash</option>
              {roster.map((c) => (
                <option key={c.id} value={c.id}>
                  A {c.name}
                </option>
              ))}
            </select>
          )}
          {needs.dice.map((d) => {
            const value = choices.dice?.[d.index]
            return (
              <div key={d.index} className="flex flex-wrap items-center gap-2 text-sm">
                <span>
                  {d.label[0]!.toUpperCase() + d.label.slice(1)}: tira {d.rolled}
                  {d.plus ? ` (${d.plus > 0 ? '+' : ''}${d.plus})` : ''}
                </span>
                <input
                  aria-label={`Resultado de ${d.rolled} (${d.label})`}
                  inputMode="numeric"
                  value={value ?? ''}
                  onChange={(e) => {
                    const n = Number(e.target.value)
                    set({
                      dice: {
                        ...choices.dice,
                        [d.index]: e.target.value === '' || !Number.isInteger(n) ? Number.NaN : n,
                      },
                    })
                  }}
                  className="field w-16 text-center font-mono"
                />
                <button
                  type="button"
                  className="btn-ghost text-sm"
                  onClick={() => set({ dice: { ...choices.dice, [d.index]: rollDice(d.spec, rng).total } })}
                >
                  Tirar por mí
                </button>
              </div>
            )
          })}
          {plan.missing.length > 0 ? (
            <p className="text-sm text-amber-300">Falta: {plan.missing.join(' · ')}</p>
          ) : error ? (
            <p className="text-sm text-red-400">{error}</p>
          ) : (
            <ul
              className="list-disc space-y-0.5 pl-5 text-sm text-emerald-100"
              aria-label="Cambios en la hoja"
            >
              {preview.length ? (
                preview.map((l, i) => <li key={i}>{l}</li>)
              ) : (
                <li>Sin cambios en la hoja.</li>
              )}
            </ul>
          )}
          {plan.notes.map((n, i) => (
            <p key={i} className="text-sm text-slate-400">
              {n}
            </p>
          ))}
        </div>
      )}
    </fieldset>
  )
}
