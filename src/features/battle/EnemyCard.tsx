/**
 * Tarjeta de una figura enemiga (F3.2): perfil, armas con su perfil del libro, rol y reglas.
 */
import { useState } from 'react'
import type { Combatant } from '../../engine/battle'
import { splitWeapons } from '../../engine/battleSetup'
import { profileLine } from './format'
import { Loadout } from './Loadout'

const ROLE_LABELS = {
  specialist: 'Especialista',
  lieutenant: 'Lugarteniente',
  unique: 'Unique Individual',
} as const

export function EnemyCard({
  enemy,
  onEdit,
}: {
  enemy: Combatant
  onEdit?(patch: { weapons: string[]; combat: number; toughness: number; name: string }): void
}) {
  const [editing, setEditing] = useState(false)
  const [weapons, setWeapons] = useState(enemy.profile.weapons.join(', '))
  const [name, setName] = useState(enemy.name)
  const [combat, setCombat] = useState(enemy.profile.combat)
  const [toughness, setToughness] = useState(enemy.profile.toughness)
  return (
    <article
      aria-label={enemy.name}
      className={`space-y-1 rounded-lg border p-3 text-sm ${
        enemy.role ? 'border-amber-800 bg-amber-950/20' : 'border-slate-800'
      }`}
    >
      <header className="flex flex-wrap items-baseline gap-2">
        <h3 className="font-semibold">{enemy.name}</h3>
        {enemy.role && (
          <span className="rounded bg-amber-900/60 px-2 text-xs text-amber-100">
            {ROLE_LABELS[enemy.role]}
          </span>
        )}
        {enemy.fearless && <span className="text-xs text-slate-400">Fearless</span>}
        {onEdit && (
          <button
            type="button"
            className="btn-ghost ml-auto min-h-9 text-xs"
            onClick={() => setEditing((v) => !v)}
          >
            {editing ? 'Cerrar' : 'Editar'}
          </button>
        )}
      </header>
      <p className="text-slate-300">{profileLine(enemy)}</p>
      <Loadout weapons={enemy.profile.weapons} rules={enemy.rules} />
      {editing && onEdit && (
        <form
          className="grid gap-2 pt-2 sm:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault()
            onEdit({ weapons: splitWeapons(weapons), combat, toughness, name: name.trim() || enemy.name })
            setEditing(false)
          }}
        >
          <label className="flex flex-col gap-1">
            Nombre
            <input className="field" value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <label className="flex flex-col gap-1">
            Armas (separadas por comas)
            <input className="field" value={weapons} onChange={(e) => setWeapons(e.target.value)} />
          </label>
          <label className="flex flex-col gap-1">
            Combat Skill
            <input
              type="number"
              className="field"
              value={combat}
              onChange={(e) => setCombat(Number(e.target.value) || 0)}
            />
          </label>
          <label className="flex flex-col gap-1">
            Toughness
            <input
              type="number"
              className="field"
              value={toughness}
              onChange={(e) => setToughness(Number(e.target.value) || 0)}
            />
          </label>
          <button type="submit" className="btn-secondary sm:col-span-2">
            Guardar ficha
          </button>
        </form>
      )}
    </article>
  )
}
