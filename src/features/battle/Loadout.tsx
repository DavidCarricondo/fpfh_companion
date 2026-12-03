/**
 * Lo que lleva una figura: armas con su perfil (Weapons, p.50), resto de equipo con su efecto de
 * la tabla de referencia y reglas especiales. Se usa al generar la fuerza y durante las rondas.
 */
import { getTable } from '../../content'
import { findItem } from '../../content/reference'
import type { Item } from '../../engine/campaign'
import { itemSummary } from '../../engine/reference'
import { ITEM_KIND_LABELS } from '../sheet/labels'
import { weaponStats } from './format'

export function Loadout({
  weapons,
  items = [],
  rules,
}: {
  weapons: readonly string[]
  /** Equipo de la hoja que no son armas (gear, gadgets, implantes, consumibles). */
  items?: readonly Item[]
  rules?: string | undefined
}) {
  return (
    <div className="space-y-1">
      <ul className="space-y-0.5">
        {weapons.map((w, i) => (
          <li key={i}>
            <span className="font-medium">{w}</span>
            {weaponStats(w) && <span className="text-slate-400"> — {weaponStats(w)}</span>}
          </li>
        ))}
        {weapons.length === 0 && <li className="text-slate-500">Sin arma anotada</li>}
      </ul>
      {items.length > 0 && (
        <ul className="space-y-0.5" aria-label="Equipo">
          {items.map((it) => {
            const ref = findItem(it.name)
            return (
              <li key={it.id}>
                <span className={`font-medium ${it.damaged ? 'text-amber-300' : ''}`}>
                  {it.name}
                  {it.damaged && ' (dañado)'}
                </span>
                <span className="text-slate-500"> · {ITEM_KIND_LABELS[it.kind]}</span>
                {ref && <span className="text-slate-400"> — {itemSummary(ref, getTable(ref.tableId))}</span>}
              </li>
            )
          })}
        </ul>
      )}
      {rules && (
        <details className="text-slate-400">
          <summary className="cursor-pointer">Reglas especiales</summary>
          <p className="mt-1">{rules}</p>
        </details>
      )}
    </div>
  )
}
