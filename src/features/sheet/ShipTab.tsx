/**
 * Pestañas Nave y Stash (F2.1).
 */
import { useState } from 'react'
import { getTable } from '../../content'
import { shipComponents } from '../../content/reference'
import type { CampaignSheet, Ship } from '../../engine/campaign'
import { parseStat } from '../../engine/reference'
import type { SheetOp } from '../../engine/sheet'
import { Card, ChipsField, NumberField, Row, TextField } from './fields'
import { AddItemForm, ItemsList } from './ItemsList'

interface TabProps {
  sheet: CampaignSheet
  apply(ops: SheetOp[]): void
}

const shipRows = getTable('ship')?.rows ?? []

export function ShipTab({ sheet, apply }: TabProps) {
  const ship = sheet.ship
  if (!ship) return <NewShipForm apply={apply} />
  const update = (patch: Partial<Ship>) => apply([{ op: 'updateShip', patch }])
  const fuelExtra = Math.floor(ship.components.length / 3)
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card title={ship.name || 'Nave sin nombre'}>
        <Row label="Nombre">
          <TextField label="Nombre de la nave" value={ship.name} onCommit={(name) => update({ name })} />
        </Row>
        <Row label="Tipo">
          <TextField label="Tipo de nave" value={ship.type} onCommit={(type) => update({ type })} />
        </Row>
        <Row label="Hull Points">
          <NumberField
            label="Hull Points máximos"
            value={ship.hullMax}
            onCommit={(hullMax) => update({ hullMax })}
          />
        </Row>
        <Row label="Daño de casco">
          <NumberField
            label="Daño de casco"
            value={ship.hullDamage}
            onCommit={(hullDamage) => update({ hullDamage })}
          />
          <span className="text-sm text-slate-400">
            {ship.hullDamage > 0 ? 'No puede viajar con seguridad (p.59).' : 'Sin daños.'}
          </span>
        </Row>
        <Row label="Deuda">
          <NumberField label="Deuda" value={ship.debt} onCommit={(debt) => update({ debt })} />
        </Row>
        <div className="space-y-1">
          <span className="text-sm text-slate-400">Rasgos</span>
          <ChipsField label="Rasgos" values={ship.traits} onChange={(traits) => update({ traits })} />
        </div>
        <button
          type="button"
          className="btn-ghost text-sm text-red-300"
          onClick={() => apply([{ op: 'setShip', ship: null }])}
        >
          Nave perdida o destruida
        </button>
      </Card>
      <Card title="Componentes">
        <ComponentList ship={ship} update={update} />
        {fuelExtra > 0 && (
          <p className="text-sm text-slate-400">
            +{fuelExtra} crédito{fuelExtra === 1 ? '' : 's'} de combustible al viajar (1 por cada 3
            componentes, p.61).
          </p>
        )}
      </Card>
    </div>
  )
}

function ComponentList({ ship, update }: { ship: Ship; update(patch: Partial<Ship>): void }) {
  const [pick, setPick] = useState('')
  const available = shipComponents.filter((r) => !ship.components.includes(r.result))
  return (
    <div className="space-y-2">
      {ship.components.length === 0 && <p className="text-sm text-slate-500">Sin componentes.</p>}
      <ul className="space-y-1">
        {ship.components.map((name, i) => {
          const row = shipComponents.find((r) => r.result === name)
          return (
            <li key={`${name}-${i}`} className="flex items-start gap-2 rounded-lg bg-slate-900 px-2 py-1">
              <div className="flex-1">
                <p>{name}</p>
                {row?.detail && <p className="text-xs text-slate-400">{row.detail}</p>}
              </div>
              <button
                type="button"
                aria-label={`Quitar ${name}`}
                className="btn-ghost text-sm"
                onClick={() => update({ components: ship.components.filter((_, j) => j !== i) })}
              >
                ✕
              </button>
            </li>
          )
        })}
      </ul>
      <div className="flex gap-2">
        <select
          aria-label="Componente"
          value={pick}
          onChange={(e) => setPick(e.target.value)}
          className="field flex-1"
        >
          <option value="">Añadir componente…</option>
          {available.map((r) => (
            <option key={r.result} value={r.result}>
              {r.result} ({String(r.fields?.cost ?? '?')} cr.)
            </option>
          ))}
        </select>
        <button
          type="button"
          className="btn-secondary"
          disabled={!pick}
          onClick={() => {
            update({ components: [...ship.components, pick] })
            setPick('')
          }}
        >
          Añadir
        </button>
      </div>
      <p className="text-xs text-slate-500">
        Añadir no descuenta créditos: las compras con coste se hacen en la Post-batalla (paso 11).
      </p>
    </div>
  )
}

function NewShipForm({ apply }: { apply(ops: SheetOp[]): void }) {
  const [type, setType] = useState('')
  const [name, setName] = useState('')
  const [hullMax, setHullMax] = useState(30)
  const [debt, setDebt] = useState(0)
  const chooseType = (t: string) => {
    setType(t)
    const row = shipRows.find((r) => r.result === t)
    const hull = parseStat(row?.fields?.hull)
    if (!Number.isNaN(hull)) setHullMax(hull)
  }
  return (
    <Card title="Sin nave">
      <p className="text-sm text-slate-400">
        Tira en la Ship Table desde la Creación (con la hoja activa se rellena sola) o anótala a mano.
      </p>
      <form
        className="grid gap-3 sm:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault()
          const row = shipRows.find((r) => r.result === type)
          const traits = row?.fields?.traits ? [String(row.fields.traits)] : []
          apply([
            {
              op: 'setShip',
              ship: {
                name: name.trim(),
                type: type.trim(),
                hullMax,
                hullDamage: 0,
                debt,
                traits,
                components: [],
              },
            },
          ])
        }}
      >
        <label className="block space-y-1">
          <span className="text-sm text-slate-400">Tipo</span>
          <select value={type} onChange={(e) => chooseType(e.target.value)} className="field w-full">
            <option value="">—</option>
            {shipRows.map((r) => (
              <option key={r.result} value={r.result}>
                {r.result}
              </option>
            ))}
          </select>
        </label>
        <label className="block space-y-1">
          <span className="text-sm text-slate-400">Nombre</span>
          <input value={name} onChange={(e) => setName(e.target.value)} className="field w-full" />
        </label>
        <label className="block space-y-1">
          <span className="text-sm text-slate-400">Hull Points</span>
          <input
            type="number"
            min={0}
            value={hullMax}
            onChange={(e) => setHullMax(Math.max(0, Number(e.target.value) || 0))}
            className="field w-full"
          />
        </label>
        <label className="block space-y-1">
          <span className="text-sm text-slate-400">Deuda</span>
          <input
            type="number"
            min={0}
            value={debt}
            onChange={(e) => setDebt(Math.max(0, Number(e.target.value) || 0))}
            className="field w-full"
          />
        </label>
        <div className="sm:col-span-2">
          <button type="submit" className="btn-primary" disabled={!type}>
            Anotar nave
          </button>
        </div>
      </form>
    </Card>
  )
}

export function StashTab({ sheet, apply }: TabProps) {
  return (
    <div className="max-w-3xl space-y-4">
      <p className="text-sm text-slate-400">
        Los objetos del Stash no se llevan a la batalla. Sin nave, el Stash admite solo 5 objetos (p.85).
        {!sheet.ship && sheet.stash.length > 5 && (
          <span className="ml-1 text-amber-300">Ahora mismo hay {sheet.stash.length}.</span>
        )}
      </p>
      <ItemsList sheet={sheet} items={sheet.stash} apply={apply} />
      <AddItemForm apply={apply} />
    </div>
  )
}
