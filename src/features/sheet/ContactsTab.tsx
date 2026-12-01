/**
 * Pestañas Contactos (Rivales y Patrones por mundo) y Mundos (F2.1).
 */
import { useState } from 'react'
import { getTable } from '../../content'
import {
  isOpenJob,
  jobName,
  UNDETERMINED,
  type CampaignSheet,
  type JobOffer,
  type Licence,
  type Patron,
  type World,
} from '../../engine/campaign'
import { jobDeadline, JOB_STATUS_LABELS } from '../../engine/jobs'
import { LICENCE_LABELS, type SheetOp } from '../../engine/sheet'
import { ulid } from '../../lib/ulid'
import { Card, ChipsField, NumberField, Row, TextField, Toggle } from './fields'

interface TabProps {
  sheet: CampaignSheet
  apply(ops: SheetOp[]): void
}

const rowNames = (...ids: string[]) => ids.flatMap((id) => getTable(id)?.rows.map((r) => r.result) ?? [])
const ENEMY_TYPES = rowNames('criminal-elements', 'hired-muscle', 'interested-parties', 'roving-threats')
const PATRON_TYPES = rowNames('patron')
const WORLD_TRAITS = rowNames('world-traits')

function WorldSelect({
  sheet,
  value,
  onChange,
  label,
}: {
  sheet: CampaignSheet
  value: string
  onChange(id: string): void
  label: string
}) {
  return (
    <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} className="field">
      <option value="">Sin mundo</option>
      {sheet.worlds.map((w) => (
        <option key={w.id} value={w.id}>
          {w.name}
        </option>
      ))}
    </select>
  )
}

export function ContactsTab({ sheet, apply }: TabProps) {
  const [rivalType, setRivalType] = useState('')
  const [patronType, setPatronType] = useState('')
  const world = sheet.currentWorldId ?? ''
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card title={`Rivales (${sheet.rivals.length})`}>
        {sheet.rivals.length === 0 && <p className="text-sm text-slate-500">Sin Rivales.</p>}
        <ul className="space-y-3">
          {sheet.rivals.map((r) => (
            <li key={r.id} className="space-y-2 rounded-lg bg-slate-900 p-3">
              <div className="flex flex-wrap items-center gap-2">
                <TextField
                  label="Nombre del Rival"
                  placeholder="Nombre (opcional)"
                  value={r.name}
                  onCommit={(name) => apply([{ op: 'updateRival', id: r.id, patch: { name } }])}
                  className="min-w-0 flex-1"
                />
                <button
                  type="button"
                  aria-label={`Quitar Rival ${r.name || r.enemyType}`}
                  className="btn-ghost text-sm"
                  onClick={() => apply([{ op: 'removeRival', id: r.id }])}
                >
                  ✕
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <TextField
                  label="Tipo de enemigo del Rival"
                  placeholder="Tipo de enemigo"
                  list="enemy-types"
                  value={r.enemyType}
                  onCommit={(enemyType) =>
                    enemyType && apply([{ op: 'updateRival', id: r.id, patch: { enemyType } }])
                  }
                  className="min-w-0 w-44"
                />
                <WorldSelect
                  sheet={sheet}
                  label="Mundo del Rival"
                  value={r.worldId}
                  onChange={(worldId) => apply([{ op: 'updateRival', id: r.id, patch: { worldId } }])}
                />
                <span className="text-slate-400">Rastreado</span>
                <Toggle
                  label="Rastreado"
                  checked={r.tracked}
                  onChange={(tracked) => apply([{ op: 'updateRival', id: r.id, patch: { tracked } }])}
                />
              </div>
            </li>
          ))}
        </ul>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            if (!rivalType.trim()) return
            apply([
              {
                op: 'addRival',
                rival: { id: ulid(), name: '', enemyType: rivalType.trim(), worldId: world, tracked: false },
              },
            ])
            setRivalType('')
          }}
        >
          <input
            aria-label="Tipo de enemigo del nuevo Rival"
            placeholder="Nuevo Rival: tipo de enemigo…"
            list="enemy-types"
            value={rivalType}
            onChange={(e) => setRivalType(e.target.value)}
            className="field min-w-0 flex-1"
          />
          <datalist id="enemy-types">
            {ENEMY_TYPES.map((t) => (
              <option key={t} value={t} />
            ))}
          </datalist>
          <button type="submit" className="btn-secondary" disabled={!rivalType.trim()}>
            Añadir
          </button>
        </form>
      </Card>

      <Card title={`Patrones (${sheet.patrons.length})`}>
        {sheet.patrons.length === 0 && <p className="text-sm text-slate-500">Sin Patrones.</p>}
        <ul className="space-y-3">
          {sheet.patrons.map((p) => (
            <PatronItem key={p.id} sheet={sheet} patron={p} apply={apply} />
          ))}
        </ul>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            if (!patronType) return
            apply([
              {
                op: 'addPatron',
                patron: { id: ulid(), type: patronType, worldId: world, persistent: false },
              },
            ])
            setPatronType('')
          }}
        >
          <select
            aria-label="Tipo del nuevo Patrón"
            value={patronType}
            onChange={(e) => setPatronType(e.target.value)}
            className="field min-w-0 flex-1"
          >
            <option value="">Nuevo Patrón…</option>
            {PATRON_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
          <button type="submit" className="btn-secondary" disabled={!patronType}>
            Añadir
          </button>
        </form>
      </Card>

      <OffersCard sheet={sheet} apply={apply} />
    </div>
  )
}

function PatronItem({ sheet, patron: p, apply }: TabProps & { patron: Patron }) {
  const update = (patch: Partial<Omit<Patron, 'id'>>) => apply([{ op: 'updatePatron', id: p.id, patch }])
  return (
    <li className="space-y-2 rounded-lg bg-slate-900 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <select
          aria-label="Tipo del Patrón"
          value={p.type}
          onChange={(e) => update({ type: e.target.value })}
          className="field"
        >
          {(PATRON_TYPES.includes(p.type) ? PATRON_TYPES : [p.type, ...PATRON_TYPES]).map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
        <TextField
          label="Nombre del Patrón"
          placeholder="Nombre (opcional)"
          value={p.name ?? ''}
          onCommit={(name) => update({ name: name || undefined })}
          className="min-w-0 flex-1"
        />
        <button
          type="button"
          aria-label={`Quitar Patrón ${p.name || p.type}`}
          className="btn-ghost text-sm"
          onClick={() => apply([{ op: 'removePatron', id: p.id }])}
        >
          ✕
        </button>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <WorldSelect
          sheet={sheet}
          label="Mundo del Patrón"
          value={p.worldId}
          onChange={(worldId) => update({ worldId })}
        />
        <span className="text-slate-400">Persistent</span>
        <Toggle label="Persistent" checked={p.persistent} onChange={(persistent) => update({ persistent })} />
      </div>
      <TextField
        label="Benefit del Patrón"
        placeholder="Benefit (se repite en sus trabajos)"
        value={p.benefit ?? ''}
        onCommit={(benefit) => update({ benefit: benefit || undefined })}
        className="w-full text-sm"
      />
    </li>
  )
}

const JOB_STATUSES = Object.keys(JOB_STATUS_LABELS) as JobOffer['status'][]

/** Ofertas de trabajo (docs/PATRON-JOBS.md §5.6): las abiertas, editables; las cerradas, como historial. */
function OffersCard({ sheet, apply }: TabProps) {
  const [showClosed, setShowClosed] = useState(false)
  const open = sheet.jobs.filter(isOpenJob)
  const closed = sheet.jobs.filter((j) => !isOpenJob(j))
  return (
    <Card title={`Ofertas (${open.length})`}>
      {open.length === 0 && <p className="text-sm text-slate-500">Sin ofertas abiertas.</p>}
      <ul className="space-y-3">
        {open.map((j) => (
          <OfferItem key={j.id} sheet={sheet} job={j} apply={apply} />
        ))}
      </ul>
      {closed.length > 0 && (
        <div>
          <button type="button" className="btn-ghost -ml-3 text-sm" onClick={() => setShowClosed((v) => !v)}>
            {showClosed ? '▾' : '▸'} Historial ({closed.length})
          </button>
          {showClosed && (
            <ul className="space-y-1 text-sm text-slate-400" aria-label="Historial de ofertas">
              {closed.map((j) => (
                <li key={j.id}>
                  Turno {j.offeredTurn} · {jobName(j)} · {JOB_STATUS_LABELS[j.status]}
                  {j.dangerPay ? ` · Danger Pay ${j.dangerPay}` : ''}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      <p className="text-xs text-slate-400">
        Una oferta no hace al Patrón contacto: pasa a Patrones solo al cumplir su trabajo (p.119).
      </p>
    </Card>
  )
}

function OfferItem({ sheet, job: j, apply }: TabProps & { job: JobOffer }) {
  const update = (patch: Partial<Omit<JobOffer, 'id'>>) => apply([{ op: 'updateJob', id: j.id, patch }])
  const deadline = jobDeadline(j, sheet.turn)
  const types = PATRON_TYPES.includes(j.patronType) ? PATRON_TYPES : [j.patronType, ...PATRON_TYPES]
  return (
    <li className="space-y-2 rounded-lg bg-slate-900 p-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        {j.patronId ? (
          <span className="font-medium">{jobName(j)} (contacto)</span>
        ) : (
          <select
            aria-label="Tipo del Patrón de la oferta"
            value={j.patronType}
            onChange={(e) => update({ patronType: e.target.value })}
            className={`field ${j.patronType === UNDETERMINED ? 'text-amber-300' : ''}`}
          >
            {types.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        )}
        <select
          aria-label={`Estado de la oferta de ${jobName(j)}`}
          value={j.status}
          onChange={(e) => update({ status: e.target.value as JobOffer['status'] })}
          className="field"
        >
          {JOB_STATUSES.map((st) => (
            <option key={st} value={st}>
              {JOB_STATUS_LABELS[st]}
            </option>
          ))}
        </select>
        <button
          type="button"
          aria-label={`Quitar oferta ${jobName(j)}`}
          className="btn-ghost ml-auto text-sm"
          onClick={() => apply([{ op: 'removeJob', id: j.id }])}
        >
          ✕
        </button>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-slate-400">Danger Pay</span>
        <NumberField
          label="Danger Pay"
          compact
          min={0}
          value={j.dangerPay}
          onCommit={(dangerPay) => update({ dangerPay })}
        />
        <span className="text-slate-400">2 dados</span>
        <Toggle
          label="Paga con 2 dados"
          checked={!!j.payRollTwice}
          onChange={(v) => update({ payRollTwice: v || undefined })}
        />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-slate-400">Plazo</span>
        <Toggle
          label="Sin plazo"
          checked={j.deadlineTurn === undefined}
          on="Sin plazo"
          off="Con plazo"
          onChange={(none) =>
            update({
              deadlineTurn: none ? undefined : sheet.turn,
              rolled: j.rolled?.includes('timeFrame') ? j.rolled : [...(j.rolled ?? []), 'timeFrame'],
            })
          }
        />
        {j.deadlineTurn !== undefined && (
          <>
            <span className="text-slate-400">hasta el turno</span>
            <NumberField
              label="Turno límite"
              compact
              value={j.deadlineTurn}
              onCommit={(deadlineTurn) => update({ deadlineTurn })}
            />
          </>
        )}
        <span className={deadline.late ? 'text-amber-300' : 'text-slate-400'}>{deadline.label}</span>
      </div>
      {(['benefits', 'hazards', 'conditions'] as const).map((k) => (
        <TextField
          key={k}
          label={`${{ benefits: 'Benefits', hazards: 'Hazards', conditions: 'Conditions' }[k]} de la oferta`}
          placeholder={{ benefits: 'Benefits', hazards: 'Hazards', conditions: 'Conditions' }[k]}
          value={j[k] ?? ''}
          onCommit={(v) => update({ [k]: v || undefined })}
          className="w-full"
        />
      ))}
    </li>
  )
}

export function WorldsTab({ sheet, apply }: TabProps) {
  const [name, setName] = useState('')
  return (
    <div className="space-y-4">
      {sheet.worlds.length === 0 && <p className="text-sm text-slate-500">Aún no hay mundos anotados.</p>}
      <div className="grid gap-4 lg:grid-cols-2">
        {sheet.worlds.map((w) => (
          <WorldCard key={w.id} sheet={sheet} world={w} apply={apply} />
        ))}
      </div>
      <form
        className="flex max-w-xl gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          if (!name.trim()) return
          apply([
            {
              op: 'addWorld',
              world: { id: ulid(), name: name.trim(), traits: [], licence: 'none', invaded: false },
              makeCurrent: sheet.worlds.length === 0,
            },
          ])
          setName('')
        }}
      >
        <input
          aria-label="Nombre del nuevo mundo"
          placeholder="Nuevo mundo…"
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="field min-w-0 flex-1"
        />
        <button type="submit" className="btn-secondary" disabled={!name.trim()}>
          Añadir
        </button>
      </form>
    </div>
  )
}

function WorldCard({ sheet, world: w, apply }: TabProps & { world: World }) {
  const update = (patch: Partial<Omit<World, 'id'>>) => apply([{ op: 'updateWorld', id: w.id, patch }])
  const current = sheet.currentWorldId === w.id
  const rivals = sheet.rivals.filter((r) => r.worldId === w.id).length
  const patrons = sheet.patrons.filter((p) => p.worldId === w.id).length
  return (
    <Card
      title={
        <>
          {w.name}
          {current && <span className="ml-2 text-sm font-normal text-sky-300">(mundo actual)</span>}
        </>
      }
      actions={
        <>
          {!current && (
            <button
              type="button"
              className="btn-ghost text-sm"
              onClick={() => apply([{ op: 'setCurrentWorld', id: w.id }])}
            >
              Ir aquí
            </button>
          )}
          <button
            type="button"
            aria-label={`Quitar mundo ${w.name}`}
            className="btn-ghost text-sm"
            onClick={() => apply([{ op: 'removeWorld', id: w.id }])}
          >
            ✕
          </button>
        </>
      }
    >
      <p className="text-sm text-slate-400">
        {rivals} Rival{rivals === 1 ? '' : 'es'} · {patrons} Patr{patrons === 1 ? 'ón' : 'ones'}
      </p>
      <Row label="Nombre">
        <TextField label="Nombre del mundo" value={w.name} onCommit={(name) => name && update({ name })} />
      </Row>
      <Row label="Licencia">
        <select
          aria-label="Licencia"
          value={w.licence}
          onChange={(e) => update({ licence: e.target.value as Licence })}
          className="field"
        >
          {(Object.keys(LICENCE_LABELS) as Licence[]).map((l) => (
            <option key={l} value={l}>
              {LICENCE_LABELS[l]}
            </option>
          ))}
        </select>
      </Row>
      <Row label="Invadido">
        <Toggle label="Invadido" checked={w.invaded} onChange={(invaded) => update({ invaded })} />
      </Row>
      <div className="space-y-1">
        <span className="text-sm text-slate-400">Rasgos</span>
        <ChipsField
          label="Rasgos del mundo"
          values={w.traits}
          suggestions={WORLD_TRAITS}
          onChange={(traits) => update({ traits })}
        />
      </div>
      <TextField
        label="Notas del mundo"
        placeholder="Notas…"
        multiline
        value={w.notes ?? ''}
        onCommit={(notes) => update({ notes: notes || undefined })}
      />
    </Card>
  )
}
