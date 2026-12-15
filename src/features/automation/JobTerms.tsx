/**
 * Términos de un trabajo de Patrón (Danger Pay, plazo, Benefits, Hazards y Conditions), con el
 * texto de cada término tal como está en sus tablas. Se muestran donde hacen falta: la oferta, la
 * batalla, la post-batalla y la ficha del Patrón en Contactos.
 */
import { getTable } from '../../content'
import { jobName, type JobOffer } from '../../engine/campaign'
import {
  CATEGORY_LABELS,
  dangerPayLabel,
  jobDeadline,
  JOB_CATEGORIES,
  JOB_STATUS_LABELS,
} from '../../engine/jobs'
import { termDetail } from './jobText'

/** Texto de la fila de Danger Pay con «roll twice». */
const rollTwiceDetail = () =>
  getTable('danger-pay')?.rows.find((r) => /roll twice/i.test(r.result))?.detail ?? undefined

/**
 * Resumen de una oferta: Danger Pay, plazo y Benefits, Hazards y Conditions. Con `details`, cada
 * término lleva debajo su texto de la tabla. El plazo se omite en los trabajos ya cerrados.
 */
export function JobSummary({ job, turn, details }: { job: JobOffer; turn: number; details?: boolean }) {
  const deadline = jobDeadline(job, turn)
  const open = job.status === 'offered' || job.status === 'accepted'
  const twice = details && job.payRollTwice ? rollTwiceDetail() : undefined
  return (
    <div className="space-y-0.5 text-slate-300">
      <div>
        Danger Pay {dangerPayLabel(job)}
        {open && (
          <>
            {' · '}
            <span className={deadline.late ? 'text-amber-300' : ''}>{deadline.label}</span>
          </>
        )}
      </div>
      {twice && <p className="pl-3 text-xs text-slate-400">{twice}</p>}
      {JOB_CATEGORIES.map((c) => {
        const value = job[c]
        if (!value) return null
        const detail = details ? termDetail(c, value) : undefined
        return (
          <div key={c}>
            {CATEGORY_LABELS[c]}: {value}
            {detail && <p className="pl-3 text-xs text-slate-400">{detail}</p>}
          </div>
        )
      })}
    </div>
  )
}

/** Tarjeta del trabajo de una batalla: quién lo ofrece, su estado y todos sus términos. */
export function JobCard({
  job,
  turn,
  title = 'Trabajo de Patrón',
}: {
  job: JobOffer
  turn: number
  title?: string
}) {
  return (
    <section
      aria-label={title}
      className="space-y-2 rounded-xl border border-amber-900/70 bg-amber-950/20 p-4 text-sm"
    >
      <header className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="font-semibold text-amber-200">{title}</h3>
        <span className="text-xs text-slate-400">p.83-84</span>
      </header>
      <p>
        <span className="font-medium">{jobName(job)}</span>
        {job.patronName && <span className="text-slate-400"> · {job.patronType}</span>}
        <span className="text-slate-400">
          {' '}
          · {job.patronId ? 'contacto' : 'Patrón nuevo'} · {JOB_STATUS_LABELS[job.status]}
        </span>
      </p>
      <JobSummary job={job} turn={turn} details />
    </section>
  )
}
