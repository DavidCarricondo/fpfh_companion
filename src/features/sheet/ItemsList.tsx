/**
 * Objetos de un tripulante o del Stash: perfil de referencia, dañado, mover y quitar; y alta.
 */
import { useState } from 'react'
import { findItem, items as itemRefs } from '../../content/reference'
import { getTable } from '../../content'
import { rosterOf, type CampaignSheet, type Item, type ItemKind } from '../../engine/campaign'
import { itemSummary } from '../../engine/reference'
import type { SheetOp } from '../../engine/sheet'
import { ulid } from '../../lib/ulid'
import { ITEM_KIND_LABELS } from './labels'

interface Props {
  sheet: CampaignSheet
  items: readonly Item[]
  /** Dueño actual (undefined = Stash). */
  ownerId?: string
  apply(ops: SheetOp[]): void
}

export function ItemsList({ sheet, items, ownerId, apply }: Props) {
  const roster = rosterOf(sheet)
  if (items.length === 0) return <p className="text-sm text-slate-500">Sin objetos.</p>
  return (
    <ul className="space-y-1">
      {items.map((it) => {
        const ref = findItem(it.name)
        return (
          <li key={it.id} className="flex flex-wrap items-center gap-2 rounded-lg bg-slate-900 px-2 py-1">
            <div className="min-w-0 flex-1">
              <span className={it.damaged ? 'text-amber-300' : ''}>
                {it.name}
                {it.damaged && ' (dañado)'}
              </span>
              <span className="ml-2 text-xs text-slate-500">{ITEM_KIND_LABELS[it.kind]}</span>
              {ref && <p className="text-xs text-slate-400">{itemSummary(ref, getTable(ref.tableId))}</p>}
            </div>
            <button
              type="button"
              className="btn-ghost text-sm"
              onClick={() => apply([{ op: 'updateItem', itemId: it.id, patch: { damaged: !it.damaged } }])}
            >
              {it.damaged ? 'Reparado' : 'Dañar'}
            </button>
            <select
              aria-label={`Mover ${it.name}`}
              value=""
              onChange={(e) => {
                const to = e.target.value
                if (!to) return
                apply([{ op: 'moveItem', itemId: it.id, ...(to === 'stash' ? {} : { to }) }])
              }}
              className="field text-sm"
            >
              <option value="">Mover a…</option>
              {ownerId !== undefined && <option value="stash">Stash</option>}
              {roster
                .filter((c) => c.id !== ownerId)
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
            </select>
            <button
              type="button"
              aria-label={`Quitar ${it.name}`}
              className="btn-ghost text-sm"
              onClick={() => apply([{ op: 'removeItem', itemId: it.id }])}
            >
              ✕
            </button>
          </li>
        )
      })}
    </ul>
  )
}

export function AddItemForm({ to, apply }: { to?: string; apply(ops: SheetOp[]): void }) {
  const [name, setName] = useState('')
  const [kind, setKind] = useState<ItemKind | ''>('')
  const ref = findItem(name)
  const effectiveKind: ItemKind = kind || ref?.kind || 'gear'
  return (
    <form
      className="flex flex-wrap gap-2"
      onSubmit={(e) => {
        e.preventDefault()
        if (!name.trim()) return
        const item: Item = { id: ulid(), name: ref?.name ?? name.trim(), kind: effectiveKind, damaged: false }
        apply([{ op: 'addItem', item, ...(to ? { to } : {}) }])
        setName('')
        setKind('')
      }}
    >
      <input
        aria-label="Nombre del objeto"
        placeholder="Añadir objeto…"
        list="item-names"
        value={name}
        onChange={(e) => setName(e.target.value)}
        className="field min-w-0 flex-1"
      />
      <datalist id="item-names">
        {itemRefs.map((r) => (
          <option key={`${r.tableId}:${r.name}`} value={r.name} />
        ))}
      </datalist>
      <select
        aria-label="Tipo de objeto"
        value={kind || effectiveKind}
        onChange={(e) => setKind(e.target.value as ItemKind)}
        className="field"
      >
        {(Object.keys(ITEM_KIND_LABELS) as ItemKind[]).map((k) => (
          <option key={k} value={k}>
            {ITEM_KIND_LABELS[k]}
          </option>
        ))}
      </select>
      <button type="submit" className="btn-secondary" disabled={!name.trim()}>
        Añadir
      </button>
    </form>
  )
}
