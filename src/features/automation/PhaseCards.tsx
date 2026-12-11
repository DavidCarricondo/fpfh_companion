/**
 * Automatismos al inicio de cada fase (v2): llegada a un mundo nuevo (Viaje), resumen del mundo
 * actual (rasgos, Rivales y Patrones locales con sus trabajos), inicio del Mundo con un solo
 * Confirmar (F2.13), tareas de la tripulación (F2.14) y resultado de la batalla
 * para el progreso de victoria (F2.18).
 */
import { useState } from 'react'
import { Link } from 'react-router'
import { worldStartPlan } from '../../engine/automation'
import {
  currentWorld,
  isOpenJob,
  jobName,
  localPatrons,
  localRivals,
  rosterOf,
  UNDETERMINED,
} from '../../engine/campaign'
import { JOB_STATUS_LABELS, pinWorldlessOps, travelJobOps } from '../../engine/jobs'
import { JobSummary } from './JobPanels'
import { LICENCE_LABELS } from '../../engine/sheet'
import { MAX_PER_TASK, TASKS, type TaskId } from '../../engine/checks'
import type { SheetOp } from '../../engine/sheet'
import type { StepDef, StepPhase } from '../../engine/types'
import { ulid } from '../../lib/ulid'
import { useAppStore } from '../../store/campaign'
import type { Campaign, TurnProgress } from '../../store/types'
import { flagLabel } from '../checklist/flags'
import { useApplySheet } from '../sheet/useApplySheet'
import { summarize } from '../../engine/battleSummary'
import { useTurnBattle } from '../battle/hooks'
import { Aftermath, SummaryList } from '../battle/SummaryView'

interface Props {
  campaign: Campaign
  turn: number
  phases: readonly StepPhase[]
  steps: readonly StepDef[]
  progress: TurnProgress
  flags: Readonly<Record<string, boolean>>
  onOpenStep(stepId: string): void
}

export function PhaseCards(props: Props) {
  const { campaign, phases, flags } = props
  const aftermath = phases.includes('post-battle') ? <BattleAftermathCard {...props} /> : null
  if (!campaign.settings.automation) return aftermath
  return (
    <div className="space-y-3">
      {aftermath}
      {phases.includes('travel') && flags.traveling && <ArrivalCard {...props} />}
      {phases.includes('world') && <CurrentWorldCard {...props} />}
      {phases.includes('world') && <WorldStartCard {...props} />}
      {phases.includes('world') && <TasksCard {...props} />}
      {phases.includes('post-battle') && <BattleResultCard {...props} />}
    </div>
  )
}

const card = 'space-y-2 rounded-xl border border-emerald-900 bg-emerald-950/20 p-3'

function useMarkSteps(campaign: Campaign, turn: number, steps: readonly StepDef[]) {
  const setStepSlot = useAppStore((s) => s.setStepSlot)
  return (ids: readonly string[], progress: TurnProgress) => {
    for (const id of ids) {
      const step = steps.find((s) => s.id === id)
      if (step && !progress.checked[id]?.[0])
        setStepSlot({ campaignId: campaign.id, turn, step, slot: 0, value: true })
    }
  }
}

/** Mundo actual: rasgos, licencia, invasión, Rivales y contactos locales, y las ofertas de trabajo. */
function CurrentWorldCard({ campaign, turn }: Props) {
  const world = currentWorld(campaign)
  const rivals = localRivals(campaign)
  const patrons = localPatrons(campaign)
  // Ofertas del mundo: las abiertas y las que se decidieron este turno.
  const offers = campaign.jobs.filter(
    (j) =>
      (!campaign.currentWorldId || !j.worldId || j.worldId === campaign.currentWorldId) &&
      (isOpenJob(j) || j.offeredTurn === turn || j.resolvedTurn === turn),
  )
  const edit = (tab: string, text: string) => (
    <Link to={`/c/${campaign.id}/sheet?tab=${tab}`} className="text-sm text-sky-400 underline">
      {text}
    </Link>
  )
  return (
    <section className={card} aria-label="Mundo actual">
      <div className="flex flex-wrap items-baseline gap-x-3">
        <h3 className="font-semibold text-emerald-200">
          {world ? `Mundo actual: ${world.name}` : 'Sin mundo actual'}
        </h3>
        {edit('worlds', world ? 'Editar mundo' : 'Anotar en Hoja → Mundos')}
      </div>
      {world && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-slate-400">Licencia: {LICENCE_LABELS[world.licence]}</span>
          {world.invaded && <span className="chip border-red-800 text-red-200">Invadido</span>}
          {world.traits.length ? (
            world.traits.map((t) => (
              <span key={t} className="chip border-slate-700 text-slate-200">
                {t}
              </span>
            ))
          ) : (
            <span className="text-slate-500">Sin rasgos anotados</span>
          )}
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <h4 className="text-sm font-medium text-slate-300">Rivales locales ({rivals.length})</h4>
          {rivals.length === 0 ? (
            <p className="text-sm text-slate-500">Ninguno.</p>
          ) : (
            <ul aria-label="Rivales locales" className="space-y-1 text-sm">
              {rivals.map((r) => (
                <li key={r.id}>
                  {r.name ? `${r.name} · ` : ''}
                  <span className={r.enemyType === UNDETERMINED ? 'text-amber-300' : ''}>{r.enemyType}</span>
                  {r.tracked && <span className="text-slate-400"> · rastreado</span>}
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="space-y-1">
          <h4 className="text-sm font-medium text-slate-300">Patrones locales ({patrons.length})</h4>
          {patrons.length === 0 ? (
            <p className="text-sm text-slate-500">Ninguno.</p>
          ) : (
            <ul aria-label="Patrones locales" className="space-y-1 text-sm">
              {patrons.map((p) => (
                <li key={p.id}>
                  {p.name ? `${p.name} · ` : ''}
                  <span className={p.type === UNDETERMINED ? 'text-amber-300' : ''}>{p.type}</span>
                  {p.persistent && <span className="text-slate-400"> · Persistent</span>}
                  {p.benefit && <span className="text-slate-400"> · Benefit: {p.benefit}</span>}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
      <div className="space-y-1">
        <h4 className="text-sm font-medium text-slate-300">Ofertas de este turno ({offers.length})</h4>
        {offers.length === 0 ? (
          <p className="text-sm text-slate-500">Ninguna.</p>
        ) : (
          <ul aria-label="Ofertas de este turno" className="space-y-2 text-sm">
            {offers.map((j) => (
              <li key={j.id}>
                <div>
                  <span className={j.patronType === UNDETERMINED ? 'text-amber-300' : ''}>{jobName(j)}</span>
                  <span className="text-slate-400"> · {j.patronId ? 'contacto' : 'Patrón nuevo'}</span>
                  <span className="text-slate-400"> · {JOB_STATUS_LABELS[j.status]}</span>
                </div>
                <div className="pl-3">
                  <JobSummary job={j} turn={turn} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
      {edit('contacts', 'Editar Rivales, Patrones y ofertas')}
    </section>
  )
}

/**
 * Llegada a un mundo nuevo: lo anota como actual y se lleva a los Patrones Persistent y sus
 * ofertas abiertas; las demás ofertas caducan (p.72).
 */
function ArrivalCard({ campaign, turn }: Props) {
  const apply = useApplySheet(campaign.id)
  const [name, setName] = useState('')
  const arrived = useAppStore((s) =>
    s.log.some(
      (e) =>
        e.campaignId === campaign.id && e.turn === turn && e.stepId === 'travel.arrival.world' && !e.undone,
    ),
  )
  const current = campaign.worlds.find((w) => w.id === campaign.currentWorldId)
  return (
    <section className={card} aria-label="Mundo de destino">
      <h3 className="font-semibold text-emerald-200">Mundo de destino</h3>
      {arrived ? (
        <p className="text-sm">Habéis llegado a {current?.name}.</p>
      ) : (
        <form
          className="flex flex-wrap gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            if (!name.trim()) return
            const id = ulid()
            const ops: SheetOp[] = [
              ...pinWorldlessOps(campaign, ulid),
              {
                op: 'addWorld',
                world: { id, name: name.trim(), traits: [], licence: 'none', invaded: false },
                makeCurrent: true,
              },
              ...campaign.patrons
                .filter((p) => p.persistent)
                .map((p): SheetOp => ({ op: 'updatePatron', id: p.id, patch: { worldId: id } })),
              ...travelJobOps(campaign, id),
            ]
            apply(ops, { phase: 'travel', stepId: 'travel.arrival.world' })
            setName('')
          }}
        >
          <input
            aria-label="Nombre del mundo de destino"
            placeholder="Nombre del nuevo mundo…"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="field min-w-0 flex-1"
          />
          <button type="submit" className="btn-secondary" disabled={!name.trim()}>
            Llegar
          </button>
        </form>
      )}
      <p className="text-xs text-slate-400">
        Los Patrones Persistent (y sus ofertas) os acompañan; los demás contactos y los Rivales se quedan en{' '}
        {current?.name ?? 'el mundo anterior'} hasta que tiréis si os siguen (paso Rivales). Las demás ofertas
        caducan, incluidas las «Any time.».
      </p>
    </section>
  )
}

function WorldStartCard({ campaign, turn, steps, progress }: Props) {
  const apply = useApplySheet(campaign.id)
  const mark = useMarkSteps(campaign, turn, steps)
  const plan = worldStartPlan(campaign, ulid)
  const done = !!progress.checked['world.upkeep.pay']?.[0]
  return (
    <section className={card} aria-label="Inicio del Mundo">
      <h3 className="font-semibold text-emerald-200">Inicio del Mundo {done && '✓'}</h3>
      {done ? (
        <p className="text-sm text-slate-400">Mantenimiento hecho este turno.</p>
      ) : (
        <>
          <ul className="list-disc pl-5 text-sm">
            {plan.lines.map((l, i) => (
              <li key={i}>{l}</li>
            ))}
          </ul>
          {plan.notes.map((n, i) => (
            <p key={i} className="text-sm text-amber-200">
              {n}
            </p>
          ))}
          <button
            type="button"
            className="btn-primary"
            onClick={() => {
              const id = apply(plan.ops, {
                phase: 'world',
                stepId: 'world.upkeep.pay',
                text: `Inicio del Mundo: ${plan.lines.join(' · ')}`,
              })
              if (id || plan.ops.length === 0) mark(plan.steps, progress)
            }}
          >
            Confirmar mantenimiento
          </button>
        </>
      )}
    </section>
  )
}

const taskLabel = (id: TaskId) => TASKS.find((t) => t.id === id)!.label

function TasksCard({ campaign, turn, steps, progress, onOpenStep }: Props) {
  const setTask = useAppStore((s) => s.setTask)
  const apply = useApplySheet(campaign.id)
  const mark = useMarkSteps(campaign, turn, steps)
  const tasks = progress.tasks ?? {}
  const crew = rosterOf(campaign).filter(
    (c) => c.status === 'active' || c.training.some((t) => /pain suppressor/i.test(t)),
  )
  const count = (t: TaskId) => Object.values(tasks).filter((x) => x === t).length
  const byTask = TASKS.map((t) => ({ ...t, who: crew.filter((c) => tasks[c.id] === t.id) })).filter(
    (t) => t.who.length,
  )
  const trained = !!progress.checked['world.tasks.train']?.[0]
  return (
    <section className={card} aria-label="Tareas de la tripulación">
      <h3 className="font-semibold text-emerald-200">Tareas de la tripulación</h3>
      <p className="text-xs text-slate-400">
        Una tarea por tripulante, máximo {MAX_PER_TASK} por tarea; Sick Bay no trabaja (p.76).
      </p>
      <ul className="space-y-1">
        {crew.map((c) => (
          <li key={c.id} className="flex flex-wrap items-center gap-2 text-sm">
            <span className="min-w-28">{c.name}</span>
            <select
              aria-label={`Tarea de ${c.name}`}
              value={tasks[c.id] ?? ''}
              onChange={(e) => {
                const task = (e.target.value || null) as TaskId | null
                setTask({
                  campaignId: campaign.id,
                  turn,
                  characterId: c.id,
                  task,
                  label: task ? `${c.name} → ${taskLabel(task)}` : `${c.name}: sin tarea`,
                })
              }}
              className="field"
            >
              <option value="">Sin tarea</option>
              {TASKS.map((t) => (
                <option
                  key={t.id}
                  value={t.id}
                  disabled={tasks[c.id] !== t.id && count(t.id) >= MAX_PER_TASK}
                >
                  {t.label} ({count(t.id)}/{MAX_PER_TASK})
                </option>
              ))}
            </select>
          </li>
        ))}
      </ul>
      {byTask.length > 0 && (
        <div className="flex flex-wrap gap-2 border-t border-emerald-900 pt-2">
          {byTask.map((t) =>
            t.id === 'train' ? (
              <button
                key={t.id}
                type="button"
                className="btn-secondary text-sm"
                disabled={trained}
                onClick={() => {
                  const ops: SheetOp[] = t.who.map((c) => ({
                    op: 'adjustCharacter',
                    id: c.id,
                    field: 'xp',
                    amount: 1,
                  }))
                  apply(ops, { phase: 'world', stepId: 'world.tasks.train' })
                  mark(['world.tasks.train'], progress)
                }}
              >
                Train: +1 XP a {t.who.map((c) => c.name).join(' y ')}
                {trained ? ' ✓' : ''}
              </button>
            ) : t.id === 'decoy' ? (
              <span key={t.id} className="chip border-slate-700 text-sm text-slate-300">
                Decoy: {t.who.map((c) => c.name).join(' y ')} (cuenta en «Comprobar Rivales»)
              </span>
            ) : (
              <button
                key={t.id}
                type="button"
                className="btn-secondary text-sm"
                onClick={() => onOpenStep(t.stepId)}
              >
                {t.label}: {t.who.map((c) => c.name).join(' y ')} →
              </button>
            ),
          )}
        </div>
      )}
    </section>
  )
}

/** v3 (F3.14): lo que deja planteado la batalla cerrada del turno. */
function BattleAftermathCard({ campaign, turn }: Props) {
  const battle = useTurnBattle(campaign.id, turn)
  if (!battle || battle.stage !== 'done') return null
  return (
    <div className="space-y-2">
      <SummaryList battle={battle} summary={summarize(battle)} />
      <Aftermath campaign={campaign} battle={battle} summary={summarize(battle)} />
    </div>
  )
}

const RESULT_FLAGS = ['battle-won', 'held-the-field', 'unique-killed', 'quest-finale'] as const

function BattleResultCard({ campaign, turn, flags }: Props) {
  const setFlag = useAppStore((s) => s.setFlag)
  const apply = useApplySheet(campaign.id)
  const recorded = useAppStore((s) =>
    s.log.some(
      (e) =>
        e.campaignId === campaign.id && e.turn === turn && e.stepId === 'post.victory-progress' && !e.undone,
    ),
  )
  const ops: SheetOp[] = [
    ...(flags['battle-won']
      ? [{ op: 'adjustVictory' as const, counter: 'battlesWon' as const, amount: 1 }]
      : []),
    ...(flags['unique-killed']
      ? [{ op: 'adjustVictory' as const, counter: 'uniqueKills' as const, amount: 1 }]
      : []),
    ...(flags['quest-finale'] && flags['battle-won']
      ? [
          { op: 'adjustVictory' as const, counter: 'questsCompleted' as const, amount: 1 },
          { op: 'setQuest' as const, quest: null },
        ]
      : []),
  ]
  return (
    <section className={card} aria-label="Resultado de la batalla">
      <h3 className="font-semibold text-emerald-200">Resultado de la batalla</h3>
      {RESULT_FLAGS.map((f) => (
        <label key={f} className="flex min-h-11 items-center gap-3 text-sm">
          <input
            type="checkbox"
            checked={!!flags[f]}
            onChange={(e) =>
              setFlag({
                campaignId: campaign.id,
                turn,
                flag: f,
                label: flagLabel(f),
                value: e.target.checked,
              })
            }
            className="size-5 accent-emerald-500"
          />
          {flagLabel(f)}
        </label>
      ))}
      <p className="text-xs text-slate-400">
        Estas respuestas rellenan la paga, la XP, los Rivales y la Quest de los pasos siguientes.
      </p>
      <button
        type="button"
        className="btn-secondary text-sm"
        disabled={recorded || ops.length === 0}
        onClick={() => apply(ops, { phase: 'post-battle', stepId: 'post.victory-progress' })}
      >
        {recorded ? '✓ Anotado en el progreso de victoria' : 'Anotar en el progreso de victoria'}
      </button>
    </section>
  )
}
