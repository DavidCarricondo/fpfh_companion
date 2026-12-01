/**
 * Trabajos de Patrón en el turno (docs/PATRON-JOBS.md §5): generar cada oferta, aceptarla o
 * rechazarla, y el estado del Patrón tras la batalla. Cada acción pasa por `applySheet` (diario
 * con su parche para deshacer).
 */
import { useState } from 'react'
import { getTable } from '../../content'
import {
  battleJob,
  jobComplete,
  jobName,
  jobRolled,
  localJobs,
  UNDETERMINED,
  type JobOffer,
} from '../../engine/campaign'
import { rollDice, type Rng } from '../../engine/dice'
import {
  acceptOps,
  addContactOps,
  CATEGORY_LABELS,
  CATEGORY_TABLES,
  closeJobOps,
  dangerPayLabel,
  jobCategoryMissOp,
  jobDeadline,
  JOB_CATEGORIES,
  JOB_STATUS_LABELS,
  jobThreshold,
  newOffer,
  patronStatus,
  rejectOps,
  vengefulOps,
  type JobCategory,
} from '../../engine/jobs'
import type { StepDef } from '../../engine/types'
import { cryptoRng } from '../../lib/random'
import { ulid } from '../../lib/ulid'
import { useAppStore } from '../../store/campaign'
import type { Campaign } from '../../store/types'
import { useUiStore } from '../../store/ui'
import { useApplySheet } from '../sheet/useApplySheet'
import { generableJobs, useActiveJob } from './useActiveJob'

interface Props {
  campaign: Campaign
  turn: number
  step: StepDef
  flags: Readonly<Record<string, boolean>>
  rng?: Rng
}

const box = 'space-y-3 rounded-xl border border-emerald-900 bg-emerald-950/20 p-4'

const origin = (j: JobOffer) => (j.patronId ? 'contacto' : 'nuevo')

function useMarkStep(campaign: Campaign, turn: number, step: StepDef) {
  const setStepSlot = useAppStore((s) => s.setStepSlot)
  const checked = useAppStore((s) => !!s.progress[`${campaign.id}:${turn}`]?.checked[step.id]?.[0])
  return () => {
    if (!checked) setStepSlot({ campaignId: campaign.id, turn, step, slot: 0, value: true })
  }
}

/** Resumen de una oferta: Danger Pay, plazo y Benefits, Hazards y Conditions. */
export function JobSummary({ job, turn }: { job: JobOffer; turn: number }) {
  const deadline = jobDeadline(job, turn)
  return (
    <div className="text-slate-300">
      <div>
        Danger Pay {dangerPayLabel(job)} ·{' '}
        <span className={deadline.late ? 'text-amber-300' : ''}>{deadline.label}</span>
      </div>
      {JOB_CATEGORIES.map((c) =>
        job[c] ? (
          <div key={c}>
            {CATEGORY_LABELS[c]}: {job[c]}
          </div>
        ) : null,
      )}
    </div>
  )
}

// --- «Generar cada oferta de Patrón» (§5.2) ---------------------------------------------------

export function JobRollPanel({ campaign, turn, step, rng = cryptoRng }: Props) {
  const apply = useApplySheet(campaign.id)
  const setActiveJob = useUiStore((s) => s.setActiveJob)
  const setLastTable = useUiStore((s) => s.setLastTable)
  const jobs = generableJobs(campaign)
  const job = useActiveJob(campaign)
  const addOffer = () => {
    const id = ulid()
    const at = apply(
      [{ op: 'addJob', job: newOffer({ id, worldId: campaign.currentWorldId ?? '', turn: campaign.turn }) }],
      { phase: 'world', stepId: step.id },
    )
    if (at) setActiveJob(campaign.id, id)
  }
  return (
    <section className={box} aria-label="Oferta que se genera">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="font-semibold text-emerald-200">Oferta que se genera</h3>
        {jobs.length > 1 && job && (
          <select
            aria-label="Oferta"
            value={job.id}
            onChange={(e) => setActiveJob(campaign.id, e.target.value)}
            className="field"
          >
            {jobs.map((j) => (
              <option key={j.id} value={j.id}>
                {jobName(j)} ({origin(j)}){jobComplete(j) ? ' ✓' : ''}
              </option>
            ))}
          </select>
        )}
        <button type="button" className="btn-ghost text-sm" onClick={addOffer}>
          + Oferta
        </button>
      </div>
      {!job ? (
        <p className="text-sm text-slate-400">
          No hay ofertas abiertas en este mundo. Find a Patron con éxito las crea; «+ Oferta» añade una a mano
          (p. ej. de una Exploration).
        </p>
      ) : (
        <JobParts
          key={job.id}
          campaign={campaign}
          turn={turn}
          step={step}
          job={job}
          rng={rng}
          apply={apply}
          openTable={(id) => setLastTable(step.id, id)}
        />
      )}
    </section>
  )
}

function JobParts({
  campaign,
  turn,
  step,
  job,
  rng,
  apply,
  openTable,
}: {
  campaign: Campaign
  turn: number
  step: StepDef
  job: JobOffer
  rng: Rng
  apply: ReturnType<typeof useApplySheet>
  openTable(tableId: string): void
}) {
  const typed = job.patronType !== UNDETERMINED
  const contact = job.patronId ? campaign.patrons.find((p) => p.id === job.patronId) : undefined
  const pending = (
    part: 'patron' | 'dangerPay' | 'timeFrame',
    tableId: string,
    label: string,
    value: string,
  ) => (
    <li className="flex flex-wrap items-center gap-2">
      <span className="min-w-24 text-slate-400">{label}</span>
      {jobRolled(job, part) ? (
        <span>{value}</span>
      ) : (
        <button
          type="button"
          className="btn-secondary min-h-9 px-3 text-sm"
          onClick={() => openTable(tableId)}
        >
          Tirar en {getTable(tableId)?.name ?? tableId} ↓
        </button>
      )}
    </li>
  )
  return (
    <div className="space-y-2 text-sm">
      <ul className="space-y-1.5">
        <li className="flex flex-wrap items-center gap-2">
          <span className="min-w-24 text-slate-400">Patrón</span>
          {typed ? (
            <span>
              {jobName(job)} <span className="text-slate-400">({origin(job)})</span>
            </span>
          ) : (
            <button
              type="button"
              className="btn-secondary min-h-9 px-3 text-sm"
              onClick={() => openTable('patron')}
            >
              Tirar en Patron Table ↓
            </button>
          )}
          {!typed && job.patronId && (
            <span className="text-slate-400">(tu contacto: el tipo se guarda también en Contactos)</span>
          )}
        </li>
        {pending('dangerPay', 'danger-pay', 'Danger Pay', dangerPayLabel(job))}
        {pending('timeFrame', 'time-frame', 'Plazo', jobDeadline(job, turn).label)}
        {JOB_CATEGORIES.map((c) => (
          <CategoryRoll
            key={c}
            step={step}
            job={job}
            category={c}
            typed={typed}
            rng={rng}
            apply={apply}
            openTable={openTable}
            fixed={c === 'benefits' ? contact?.benefit : undefined}
          />
        ))}
      </ul>
      {jobComplete(job) && (
        <p className="text-emerald-300">Oferta generada. Acéptala o recházala en el paso siguiente.</p>
      )}
    </div>
  )
}

/** D10 contra el umbral de la categoría (8+, o 5+ según el tipo de Patrón, p.83); si llega, subtabla. */
function CategoryRoll({
  step,
  job,
  category,
  typed,
  rng,
  apply,
  openTable,
  fixed,
}: {
  step: StepDef
  job: JobOffer
  category: JobCategory
  typed: boolean
  rng: Rng
  apply: ReturnType<typeof useApplySheet>
  openTable(tableId: string): void
  fixed?: string
}) {
  const [value, setValue] = useState('')
  const [hit, setHit] = useState(false)
  const label = CATEGORY_LABELS[category]
  const table = CATEGORY_TABLES[category]
  if (jobRolled(job, category))
    return (
      <li className="flex flex-wrap items-center gap-2">
        <span className="min-w-24 text-slate-400">{label}</span>
        <span>{job[category] || 'ninguno'}</span>
      </li>
    )
  const threshold = jobThreshold(job.patronType, category)
  const n = Number(value)
  const valid = value !== '' && Number.isInteger(n) && n >= 1 && n <= 10
  const resolve = () => {
    if (!valid) return
    if (n >= threshold) {
      setHit(true)
      openTable(table)
      return
    }
    apply([jobCategoryMissOp(job, category)], {
      phase: 'world',
      stepId: step.id,
      text: `${jobName(job)}: sin ${label} (D10 ${n}, necesita ${threshold}+)`,
    })
  }
  return (
    <li className="flex flex-wrap items-center gap-2">
      <span className="min-w-24 text-slate-400">{label}</span>
      {fixed ? (
        <button
          type="button"
          className="btn-secondary min-h-9 px-3 text-sm"
          onClick={() =>
            apply(
              [
                {
                  op: 'updateJob',
                  id: job.id,
                  patch: { benefits: fixed, rolled: [...(job.rolled ?? []), 'benefits'] },
                },
              ],
              { phase: 'world', stepId: step.id },
            )
          }
        >
          Benefit fijo del contacto: {fixed}
        </button>
      ) : !typed ? (
        <span className="text-slate-500">Tira antes el tipo de Patrón</span>
      ) : hit ? (
        <button type="button" className="btn-secondary min-h-9 px-3 text-sm" onClick={() => openTable(table)}>
          ✓ {n} ≥ {threshold}+: tirar en {getTable(table)?.name ?? table} ↓
        </button>
      ) : (
        <>
          <input
            aria-label={`D10 de ${label}`}
            inputMode="numeric"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            className="field w-14 text-center font-mono"
          />
          <button
            type="button"
            className="btn-ghost text-sm"
            onClick={() => setValue(String(rollDice('D10', rng).total))}
          >
            Tirar por mí
          </button>
          <span className="text-slate-400">
            {threshold}+{threshold === 5 ? ` (${job.patronType})` : ''}
          </span>
          <button
            type="button"
            className="btn-secondary min-h-9 px-3 text-sm"
            disabled={!valid}
            onClick={resolve}
          >
            Confirmar {label}
          </button>
        </>
      )}
    </li>
  )
}

// --- «Aceptar o rechazar el trabajo» (§5.3) ----------------------------------------------------

export function JobAcceptPanel({ campaign, turn, step }: Props) {
  const apply = useApplySheet(campaign.id)
  const mark = useMarkStep(campaign, turn, step)
  const jobs = localJobs(campaign)
  const decidedThisTurn = campaign.jobs.filter(
    (j) => j.offeredTurn === turn && (j.status === 'rejected' || j.status === 'expired'),
  )
  return (
    <section className={box} aria-label="Ofertas de trabajo">
      <h3 className="font-semibold text-emerald-200">Ofertas de trabajo</h3>
      {jobs.length === 0 && <p className="text-sm text-slate-400">No hay ofertas abiertas en este mundo.</p>}
      <ul className="space-y-3 text-sm">
        {jobs.map((j) => {
          const accept = acceptOps(campaign, j.id)
          return (
            <li key={j.id} className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium">
                  {jobName(j)} <span className="font-normal text-slate-400">({origin(j)})</span>
                </span>
                {j.status === 'accepted' ? (
                  <span className="chip border-emerald-700 text-emerald-200">Aceptado</span>
                ) : (
                  <>
                    <button
                      type="button"
                      className="btn-primary min-h-9 px-3 text-sm"
                      disabled={!!accept.error}
                      title={accept.error}
                      onClick={() => {
                        if (apply(accept.ops, { phase: 'world', stepId: step.id })) mark()
                      }}
                    >
                      Aceptar
                    </button>
                    <button
                      type="button"
                      className="btn-secondary min-h-9 px-3 text-sm"
                      onClick={() => {
                        apply(rejectOps(j.id), { phase: 'world', stepId: step.id })
                        if (jobs.filter((x) => x.status === 'offered').length === 1) mark()
                      }}
                    >
                      Rechazar
                    </button>
                  </>
                )}
              </div>
              <JobSummary job={j} turn={turn} />
              {!jobComplete(j) && j.status === 'offered' && (
                <p className="text-amber-300">Aún sin generar del todo (paso anterior).</p>
              )}
              {accept.error && j.status === 'offered' && <p className="text-slate-400">{accept.error}.</p>}
            </li>
          )
        })}
      </ul>
      {decidedThisTurn.length > 0 && (
        <p className="text-xs text-slate-400">
          {decidedThisTurn
            .map((j) => `${jobName(j)}: ${JOB_STATUS_LABELS[j.status].toLowerCase()}`)
            .join(' · ')}
        </p>
      )}
      <p className="text-xs text-slate-400">
        Si rechazas la oferta de un contacto, sigue siendo contacto; la de un Patrón nuevo desaparece con
        ella.
      </p>
    </section>
  )
}

// --- «2. Patrones» tras la batalla (§5.4, p.119) ---------------------------------------------------

export function PatronStatusPanel({ campaign, turn, step, flags }: Props) {
  const apply = useApplySheet(campaign.id)
  const mark = useMarkStep(campaign, turn, step)
  const rivalMade = useAppStore((s) =>
    s.log.some(
      (e) =>
        e.campaignId === campaign.id &&
        e.turn === turn &&
        e.stepId === step.id &&
        !e.undone &&
        e.text.includes('se convierte en Rival'),
    ),
  )
  const job = battleJob(campaign, turn)
  if (!job)
    return (
      <section className={box} aria-label="Estado del Patrón">
        <p className="text-sm text-slate-400">No hay ningún trabajo de Patrón aceptado en este turno.</p>
      </section>
    )
  const name = jobName(job)
  const at = { phase: 'post-battle' as const, stepId: step.id }
  if (job.status === 'accepted') {
    const won = !!flags['battle-won']
    return (
      <section className={box} aria-label="Estado del Patrón">
        <h3 className="font-semibold text-emerald-200">Trabajo de {name}</h3>
        <p className="text-sm text-slate-300">
          Cierra el trabajo con el resultado de la batalla ({won ? 'ganada' : 'no ganada'}). Se cuenta como
          intentado: el Danger Pay se cobra aunque falle, salvo Demanding (interpretación de la app).
        </p>
        <div className="flex flex-wrap gap-2">
          {[true, false].map((ok) => (
            <button
              key={String(ok)}
              type="button"
              className={ok === won ? 'btn-primary' : 'btn-secondary'}
              onClick={() => apply(closeJobOps(campaign, job.id, ok, turn), at)}
            >
              {ok ? 'Cumplido' : 'Fallido'}
            </button>
          ))}
        </div>
      </section>
    )
  }
  const status = patronStatus(campaign, job)
  return (
    <section className={box} aria-label="Estado del Patrón">
      <h3 className="font-semibold text-emerald-200">
        Trabajo de {name}: {JOB_STATUS_LABELS[job.status].toLowerCase()}
      </h3>
      {status.kind === 'add-contact' && (
        <button
          type="button"
          className="btn-primary"
          onClick={() => {
            if (apply(addContactOps(campaign, job, ulid), { ...at, text: `${name} pasa a contactos` })) mark()
          }}
        >
          Añadir a contactos en este mundo
        </button>
      )}
      {status.kind === 'already-contact' && (
        <p className="text-sm text-slate-300">
          {name} es tu contacto{job.benefits ? ` (Benefit: ${job.benefits})` : ''}.
        </p>
      )}
      {status.kind === 'one-time' && (
        <p className="text-sm text-slate-300">One-time Contract: {name} no pasa a contactos.</p>
      )}
      {status.kind === 'rival' &&
        (rivalMade ? (
          <p className="text-sm text-slate-300">{name} ya es tu Rival.</p>
        ) : (
          <button
            type="button"
            className="btn-primary"
            onClick={() => {
              if (
                apply(vengefulOps(campaign, job, ulid), {
                  ...at,
                  text: `${name} (Vengeful) se convierte en Rival`,
                })
              )
                mark()
            }}
          >
            Se convierte en Rival
          </button>
        ))}
      {status.kind === 'none' && (
        <p className="text-sm text-slate-300">
          {job.patronId ? `${name} sigue siendo tu contacto.` : `${name} no pasa a contactos.`}
        </p>
      )}
    </section>
  )
}
