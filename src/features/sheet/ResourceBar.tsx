/**
 * Barra superior de la campaña (F2.3): créditos, puntos de historia, Rumors, casco y deuda.
 */
import { Link } from 'react-router'
import type { Campaign } from '../../store/types'
import { usesSheet } from './useApplySheet'

export function ResourceBar({ campaign: c }: { campaign: Campaign }) {
  if (!usesSheet(c)) return null
  const items: { label: string; value: string; warn?: boolean }[] = [
    { label: 'Créditos', value: String(c.credits) },
    { label: 'Historia', value: String(c.storyPoints) },
    c.quest?.active
      ? { label: 'Quest Rumors', value: String(c.quest.questRumors) }
      : { label: 'Rumors', value: String(c.rumors) },
  ]
  if (c.ship) {
    items.push({
      label: 'Casco',
      value: `${c.ship.hullMax - c.ship.hullDamage}/${c.ship.hullMax}`,
      warn: c.ship.hullDamage > 0,
    })
    items.push({ label: 'Deuda', value: String(c.ship.debt), warn: c.ship.debt >= 70 })
  }
  return (
    <Link
      to={`/c/${c.id}/sheet`}
      aria-label="Recursos de la campaña (abrir la hoja)"
      className="flex flex-wrap gap-x-4 gap-y-1 rounded-lg border border-slate-800 px-3 py-1.5 text-sm hover:bg-slate-900"
    >
      {items.map((it) => (
        <span key={it.label} className="whitespace-nowrap">
          <span className="text-slate-400">{it.label} </span>
          <span className={`font-mono font-semibold ${it.warn ? 'text-amber-300' : 'text-slate-100'}`}>
            {it.value}
          </span>
        </span>
      ))}
    </Link>
  )
}
