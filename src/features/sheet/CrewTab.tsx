/**
 * Pestaña Tripulación (F2.1): tarjeta por personaje con atributos, XP, equipo y estado.
 */
import * as Dialog from '@radix-ui/react-dialog'
import { useState, type FormEvent } from 'react'
import { ModalFrame } from '../../components/ModalFrame'
import { species as speciesList, findSpecies } from '../../content/reference'
import {
  emptyStats,
  rosterOf,
  STAT_IDS,
  type CampaignSheet,
  type Character,
  type CharacterStatus,
  type CharacterType,
  type StatId,
  type Stats,
} from '../../engine/campaign'
import { formatStat, STAT_LABELS, type CharacterPatch, type SheetOp } from '../../engine/sheet'
import { ulid } from '../../lib/ulid'
import { Card } from './fields'
import { STATUS_LABELS, TYPE_LABELS } from './labels'
import { AddItemForm, ItemsList } from './ItemsList'

const STAT_SHORT: Record<StatId, string> = {
  reactions: 'Reac',
  speed: 'Spd',
  combat: 'CS',
  toughness: 'Tough',
  savvy: 'Savvy',
  luck: 'Luck',
}

interface TabProps {
  sheet: CampaignSheet
  apply(ops: SheetOp[]): void
}

export function CrewTab({ sheet, apply }: TabProps) {
  const roster = rosterOf(sheet)
  const gone = sheet.crew.filter((c) => !roster.includes(c))
  const [showGone, setShowGone] = useState(false)
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <p className="mr-auto text-sm text-slate-400">
          {roster.length} en la tripulación (tamaño de campaña {sheet.settings.crewSize})
        </p>
        <CharacterDialog sheet={sheet} apply={apply} />
      </div>
      {roster.length === 0 && (
        <p className="rounded-xl border border-dashed border-slate-700 p-4 text-slate-400">
          Aún no hay tripulantes. Añádelos aquí o créalos con las tablas de la Creación.
        </p>
      )}
      <div className="grid gap-4 lg:grid-cols-2">
        {roster.map((c) => (
          <CharacterCard key={c.id} sheet={sheet} character={c} apply={apply} />
        ))}
      </div>
      {gone.length > 0 && (
        <div>
          <button type="button" className="btn-ghost -ml-3" onClick={() => setShowGone((v) => !v)}>
            {showGone ? '▾' : '▸'} Bajas y marchados ({gone.length})
          </button>
          {showGone && (
            <div className="grid gap-4 lg:grid-cols-2">
              {gone.map((c) => (
                <CharacterCard key={c.id} sheet={sheet} character={c} apply={apply} />
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

function CharacterCard({ sheet, character: c, apply }: TabProps & { character: Character }) {
  const origin = [c.background, c.motivation, c.class].filter(Boolean).join(' · ')
  return (
    <Card
      title={
        <>
          {c.isLeader && <span title="Líder">★ </span>}
          {c.name || 'Sin nombre'}
          <span className="ml-2 text-sm font-normal text-slate-400">{c.species}</span>
        </>
      }
      actions={
        <>
          <span
            className={`rounded px-2 py-0.5 text-xs ${
              c.status === 'active' ? 'bg-slate-800 text-slate-300' : 'bg-amber-900/60 text-amber-200'
            }`}
          >
            {STATUS_LABELS[c.status]}
            {c.sickBayTurns > 0 ? ` · ${c.sickBayTurns} t.` : ''}
          </span>
          <CharacterDialog sheet={sheet} apply={apply} character={c} />
        </>
      }
    >
      {origin && <p className="text-sm text-slate-400">{origin}</p>}
      <dl className="grid grid-cols-7 gap-1 text-center">
        {STAT_IDS.map((s) => (
          <div key={s} className="rounded bg-slate-900 py-1">
            <dt className="text-xs text-slate-400" title={STAT_LABELS[s]}>
              {STAT_SHORT[s]}
            </dt>
            <dd className="font-mono">{formatStat(s, c.stats[s])}</dd>
          </div>
        ))}
        <div className="rounded bg-slate-900 py-1">
          <dt className="text-xs text-slate-400">XP</dt>
          <dd className="font-mono">{c.xp}</dd>
        </div>
      </dl>
      {c.training.length > 0 && <p className="text-sm">Advanced Training: {c.training.join(', ')}</p>}
      {c.notes && <p className="text-sm whitespace-pre-line text-slate-300">{c.notes}</p>}
      <div className="space-y-2">
        <h4 className="text-sm font-semibold text-slate-300">Equipo</h4>
        <ItemsList sheet={sheet} items={c.equipment} ownerId={c.id} apply={apply} />
        <AddItemForm to={c.id} apply={apply} />
      </div>
    </Card>
  )
}

interface FormState {
  name: string
  species: string
  type: CharacterType
  background: string
  motivation: string
  class: string
  stats: Stats
  xp: number
  sickBayTurns: number
  status: CharacterStatus
  isLeader: boolean
  training: string
  notes: string
}

function toForm(c?: Character): FormState {
  return {
    name: c?.name ?? '',
    species: c?.species ?? 'Baseline Human',
    type: c?.type ?? 'human',
    background: c?.background ?? '',
    motivation: c?.motivation ?? '',
    class: c?.class ?? '',
    stats: c ? { ...c.stats } : { ...(findSpecies('Baseline Human')?.stats ?? emptyStats()) },
    xp: c?.xp ?? 0,
    sickBayTurns: c?.sickBayTurns ?? 0,
    status: c?.status ?? 'active',
    isLeader: c?.isLeader ?? false,
    training: c?.training.join(', ') ?? '',
    notes: c?.notes ?? '',
  }
}

/** Diferencias entre el personaje y el formulario: solo lo que cambió. */
function diffCharacter(c: Character, f: FormState): CharacterPatch {
  const patch: CharacterPatch = {}
  const opt = (v: string) => (v.trim() ? v.trim() : undefined)
  if (f.name.trim() !== c.name) patch.name = f.name.trim()
  if (f.species !== c.species) patch.species = f.species
  if (f.type !== c.type) patch.type = f.type
  for (const k of ['background', 'motivation', 'class'] as const) if (opt(f[k]) !== c[k]) patch[k] = opt(f[k])
  const stats: Partial<Stats> = {}
  for (const s of STAT_IDS) if (f.stats[s] !== c.stats[s]) stats[s] = f.stats[s]
  if (Object.keys(stats).length) patch.stats = stats
  if (f.xp !== c.xp) patch.xp = f.xp
  if (f.sickBayTurns !== c.sickBayTurns) patch.sickBayTurns = f.sickBayTurns
  if (f.status !== c.status) patch.status = f.status
  if (f.isLeader !== c.isLeader) patch.isLeader = f.isLeader
  const training = splitList(f.training)
  if (training.join() !== c.training.join()) patch.training = training
  if (opt(f.notes) !== c.notes) patch.notes = opt(f.notes)
  return patch
}

const splitList = (s: string) =>
  s
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean)

function CharacterDialog({ sheet, apply, character }: TabProps & { character?: Character }) {
  const [open, setOpen] = useState(false)
  const [f, setF] = useState<FormState>(() => toForm(character))
  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => setF((x) => ({ ...x, [k]: v }))

  const chooseSpecies = (name: string) => {
    const sp = findSpecies(name)
    setF((x) => ({
      ...x,
      species: name,
      ...(sp ? { type: sp.type, stats: { ...sp.stats, luck: x.stats.luck } } : {}),
    }))
  }

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!f.name.trim()) return
    const ops: SheetOp[] = []
    // Solo puede haber un Líder.
    if (f.isLeader && !character?.isLeader) {
      const prev = sheet.crew.find((c) => c.isLeader && c.id !== character?.id)
      if (prev) ops.push({ op: 'updateCharacter', id: prev.id, patch: { isLeader: false } })
    }
    if (character) {
      const patch = diffCharacter(character, f)
      if (Object.keys(patch).length) ops.push({ op: 'updateCharacter', id: character.id, patch })
    } else {
      ops.push({
        op: 'addCharacter',
        character: {
          id: ulid(),
          name: f.name.trim(),
          isLeader: f.isLeader,
          type: f.type,
          species: f.species,
          ...(f.background.trim() ? { background: f.background.trim() } : {}),
          ...(f.motivation.trim() ? { motivation: f.motivation.trim() } : {}),
          ...(f.class.trim() ? { class: f.class.trim() } : {}),
          stats: f.stats,
          xp: f.xp,
          upgradesBought: 0,
          equipment: [],
          sickBayTurns: f.sickBayTurns,
          training: splitList(f.training),
          status: f.status,
          ...(f.notes.trim() ? { notes: f.notes.trim() } : {}),
        },
      })
    }
    if (ops.length) apply(ops)
    setOpen(false)
  }

  const numberInput = (label: string, value: number, onChange: (n: number) => void, min = -9) => (
    <label className="block space-y-1">
      <span className="text-xs text-slate-400">{label}</span>
      <input
        type="number"
        min={min}
        value={value}
        onChange={(e) => onChange(Number(e.target.value) || 0)}
        className="field w-full font-mono"
      />
    </label>
  )

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(o) => {
        setOpen(o)
        if (o) setF(toForm(character))
      }}
    >
      <Dialog.Trigger className={character ? 'btn-ghost text-sm' : 'btn-primary'}>
        {character ? 'Editar' : 'Añadir tripulante'}
      </Dialog.Trigger>
      <ModalFrame title={character ? `Editar a ${character.name}` : 'Nuevo tripulante'} wide>
        <form onSubmit={submit} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block space-y-1">
              <span className="text-sm text-slate-400">Nombre</span>
              <input
                autoFocus
                value={f.name}
                onChange={(e) => set('name', e.target.value)}
                className="field w-full"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-sm text-slate-400">Especie (rellena el perfil base)</span>
              <select
                value={f.species}
                onChange={(e) => chooseSpecies(e.target.value)}
                className="field w-full"
              >
                {!speciesList.some((s) => s.species === f.species) && (
                  <option value={f.species}>{f.species}</option>
                )}
                {speciesList.map((s) => (
                  <option key={`${s.tableId}:${s.species}`} value={s.species}>
                    {s.species} ({TYPE_LABELS[s.type]})
                  </option>
                ))}
              </select>
            </label>
            {(['background', 'motivation', 'class'] as const).map((k) => (
              <label key={k} className="block space-y-1">
                <span className="text-sm text-slate-400">
                  {k === 'class' ? 'Class' : k[0]!.toUpperCase() + k.slice(1)}
                </span>
                <input value={f[k]} onChange={(e) => set(k, e.target.value)} className="field w-full" />
              </label>
            ))}
            <label className="block space-y-1">
              <span className="text-sm text-slate-400">Estado</span>
              <select
                value={f.status}
                onChange={(e) => set('status', e.target.value as CharacterStatus)}
                className="field w-full"
              >
                {(Object.keys(STATUS_LABELS) as CharacterStatus[]).map((s) => (
                  <option key={s} value={s}>
                    {STATUS_LABELS[s]}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <fieldset className="grid grid-cols-3 gap-2 sm:grid-cols-6">
            <legend className="mb-1 text-sm text-slate-400">Atributos</legend>
            {STAT_IDS.map((s) =>
              numberInput(STAT_LABELS[s], f.stats[s], (n) => set('stats', { ...f.stats, [s]: n })),
            )}
          </fieldset>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {numberInput('XP', f.xp, (n) => set('xp', Math.max(0, n)), 0)}
            {numberInput('Turnos en Sick Bay', f.sickBayTurns, (n) => set('sickBayTurns', Math.max(0, n)), 0)}
            <label className="col-span-2 flex min-h-11 items-center gap-3 self-end">
              <input
                type="checkbox"
                checked={f.isLeader}
                onChange={(e) => set('isLeader', e.target.checked)}
                className="size-5 accent-sky-500"
              />
              Líder de la tripulación
            </label>
          </div>
          <label className="block space-y-1">
            <span className="text-sm text-slate-400">Advanced Training (separado por comas)</span>
            <input
              value={f.training}
              onChange={(e) => set('training', e.target.value)}
              className="field w-full"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-sm text-slate-400">Notas</span>
            <textarea
              value={f.notes}
              onChange={(e) => set('notes', e.target.value)}
              rows={2}
              className="field w-full py-2"
            />
          </label>
          {character && (
            <p className="text-sm text-slate-400">
              Quitar de la hoja no es lo mismo que morir: para una baja, cambia el estado a “Muerto”.{' '}
              <button
                type="button"
                className="text-red-300 underline"
                onClick={() => {
                  apply([{ op: 'removeCharacter', id: character.id }])
                  setOpen(false)
                }}
              >
                Quitar de la hoja
              </button>
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Dialog.Close className="btn-ghost">Cancelar</Dialog.Close>
            <button type="submit" className="btn-primary" disabled={!f.name.trim()}>
              Guardar
            </button>
          </div>
        </form>
      </ModalFrame>
    </Dialog.Root>
  )
}
