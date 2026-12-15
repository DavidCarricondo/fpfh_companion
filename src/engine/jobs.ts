/**
 * Trabajos de Patrón, de la oferta al cobro (docs/PATRON-JOBS.md). Puro: los ids nuevos llegan
 * con `newId` y las tiradas, ya hechas.
 *
 * Una oferta no hace al Patrón contacto (pp.77, 119): las ofertas viven en `sheet.jobs` y solo un
 * trabajo cumplido (sin One-time Contract) añade el Patrón a `sheet.patrons`.
 */
import {
  acceptedJob,
  jobHas,
  jobIsPersistent,
  jobName,
  localPatrons,
  UNDETERMINED,
  type CampaignSheet,
  type JobOffer,
  type JobPart,
  type Patron,
} from './campaign'
import type { SheetOp } from './sheet'

/** Categorías que se tiran con un D10 contra un umbral antes de la subtabla (p.83). */
export type JobCategory = 'benefits' | 'hazards' | 'conditions'
export const JOB_CATEGORIES: readonly JobCategory[] = ['benefits', 'hazards', 'conditions']

export const CATEGORY_LABELS: Record<JobCategory, string> = {
  benefits: 'Benefits',
  hazards: 'Hazards',
  conditions: 'Conditions',
}

export const CATEGORY_TABLES: Record<JobCategory, string> = {
  benefits: 'patron-benefits',
  hazards: 'patron-hazards',
  conditions: 'patron-conditions',
}

/** Tipo de Patrón que baja el umbral de cada categoría a 5+ (p.83). */
const LOW_THRESHOLD: Record<JobCategory, string> = {
  benefits: 'Wealthy Individual',
  hazards: 'Secretive Group',
  conditions: 'Corporation',
}

/** Umbral del D10 de una categoría: 8+, o 5+ con su tipo de Patrón (p.83). */
export function jobThreshold(patronType: string, category: JobCategory): number {
  return patronType === LOW_THRESHOLD[category] ? 5 : 8
}

/** Modificador propuesto a la tirada de una tabla para esta oferta (p.83; el tope 10+ lo pone la tabla). */
export function jobRollModifier(
  job: Pick<JobOffer, 'patronType'> | undefined,
  tableId: string,
): { value: number; label: string } | undefined {
  if (!job) return undefined
  if (tableId === 'danger-pay' && job.patronType === 'Corporation') return { value: 1, label: 'Corporation' }
  if (tableId === 'time-frame' && job.patronType === 'Secretive Group')
    return { value: 1, label: 'Secretive Group' }
  return undefined
}

/** Danger Pay de una fila: «+N credit(s)», y «roll twice» para la paga con 2 dados. */
export function dangerPayFromRow(result: string): { dangerPay: number; payRollTwice: boolean } | undefined {
  const m = /\+(\d+)\s+credits?/i.exec(result)
  if (!m) return undefined
  return { dangerPay: Number(m[1]), payRollTwice: /roll twice/i.test(result) }
}

/** Turnos extra de cada fila de Time Frame; null = «Any time.» (sin plazo). */
const TIME_FRAMES: Readonly<Record<string, number | null>> = {
  'This campaign turn.': 0,
  'This or the next campaign turn.': 1,
  'This or the following 2 campaign turns.': 2,
  'Any time.': null,
}

/** Último turno del plazo para una fila de Time Frame tirada en el turno `turn`; null = sin plazo. */
export function deadlineFromRow(result: string, turn: number): number | null | undefined {
  if (!(result in TIME_FRAMES)) return undefined
  const extra = TIME_FRAMES[result]!
  return extra === null ? null : turn + extra
}

const withPart = (job: JobOffer, part: JobPart): JobPart[] =>
  job.rolled?.includes(part) ? job.rolled : [...(job.rolled ?? []), part]

/** Operación que escribe en la oferta el resultado de una tabla de Patrón. */
export function jobPartOp(
  job: JobOffer,
  part: JobPart,
  result: string,
  turn: number,
  sheet?: Pick<CampaignSheet, 'patrons'>,
): { ops?: SheetOp[]; error?: string } {
  const rolled = withPart(job, part)
  switch (part) {
    case 'patron': {
      // La oferta de un contacto ya tiene su tipo, salvo que el contacto esté «Por determinar»
      // (p. ej. uno de la creación): entonces la tabla Patron lo fija en la oferta y en el contacto.
      if (job.patronId && job.patronType !== UNDETERMINED)
        return { error: 'La oferta es de un contacto: ya tiene tipo' }
      const ops: SheetOp[] = [{ op: 'updateJob', id: job.id, patch: { patronType: result, rolled } }]
      if (job.patronId && sheet?.patrons.some((p) => p.id === job.patronId && p.type === UNDETERMINED))
        ops.push({ op: 'updatePatron', id: job.patronId, patch: { type: result } })
      return { ops }
    }
    case 'dangerPay': {
      const pay = dangerPayFromRow(result)
      if (!pay) return { error: `No se reconoce el Danger Pay «${result}»` }
      return {
        ops: [
          {
            op: 'updateJob',
            id: job.id,
            patch: { dangerPay: pay.dangerPay, payRollTwice: pay.payRollTwice || undefined, rolled },
          },
        ],
      }
    }
    case 'timeFrame': {
      const d = deadlineFromRow(result, turn)
      if (d === undefined) return { error: `No se reconoce el plazo «${result}»` }
      return {
        ops: [{ op: 'updateJob', id: job.id, patch: { deadlineTurn: d ?? undefined, rolled } }],
      }
    }
    case 'benefits':
      return {
        ops: [
          { op: 'updateJob', id: job.id, patch: { benefits: result, rolled } },
          ...fixBenefitOps(sheet, job, result),
        ],
      }
    default:
      return { ops: [{ op: 'updateJob', id: job.id, patch: { [part]: result, rolled } }] }
  }
}

/**
 * El Benefit de un Patrón se fija con su primera oferta y se repite en las siguientes, se cumplan
 * o no (p.83 y decisión del usuario): si la oferta es de un contacto que aún no tenía Benefit, se
 * guarda en él (y Persistent lo marca como tal).
 */
export function fixBenefitOps(
  sheet: Pick<CampaignSheet, 'patrons'> | undefined,
  job: Pick<JobOffer, 'patronId'>,
  benefit: string | undefined,
): SheetOp[] {
  if (!benefit || !job.patronId) return []
  const contact = sheet?.patrons.find((p) => p.id === job.patronId)
  if (!contact || contact.benefit) return []
  return [
    {
      op: 'updatePatron',
      id: contact.id,
      patch: {
        benefit,
        ...(benefit.trim().toLowerCase() === 'persistent' && !contact.persistent ? { persistent: true } : {}),
      },
    },
  ]
}

/** La tirada de una categoría no alcanzó el umbral: queda generada, sin nada. */
export function jobCategoryMissOp(job: JobOffer, category: JobCategory): SheetOp {
  return { op: 'updateJob', id: job.id, patch: { rolled: withPart(job, category) } }
}

/** Oferta nueva de Find a Patron: de un contacto (con su tipo y su Benefit fijo) o de un Patrón nuevo. */
export function newOffer(input: { id: string; worldId: string; turn: number }, contact?: Patron): JobOffer {
  const base = {
    id: input.id,
    worldId: input.worldId,
    offeredTurn: input.turn,
    dangerPay: 0,
    status: 'offered' as const,
  }
  if (!contact) return { ...base, patronType: UNDETERMINED }
  return {
    ...base,
    patronId: contact.id,
    patronType: contact.type,
    ...(contact.name ? { patronName: contact.name } : {}),
    ...(contact.benefit ? { benefits: contact.benefit } : {}),
    rolled: [
      ...(contact.type !== UNDETERMINED ? (['patron'] as const) : []),
      ...(contact.benefit ? (['benefits'] as const) : []),
    ],
  }
}

/**
 * Patrones iniciales (Creación, p.24): son locales del mundo inicial y cada uno hace su oferta en
 * el primer turno. Devuelve las ofertas de los contactos locales que aún no han ofrecido ninguna;
 * solo en el turno 1 (después, las ofertas salen de Find a Patron).
 */
export function startingPatronOffers(sheet: CampaignSheet, newId: () => string): JobOffer[] {
  if (sheet.turn !== 1) return []
  return localPatrons(sheet)
    .filter((p) => !sheet.jobs.some((j) => j.patronId === p.id))
    .map((p) => newOffer({ id: newId(), worldId: sheet.currentWorldId ?? '', turn: sheet.turn }, p))
}

/**
 * Aceptar una oferta (p.77): las demás ofertas de este turno se rechazan («elige uno de los
 * trabajos»). Solo un trabajo aceptado a la vez.
 */
export function acceptOps(sheet: CampaignSheet, jobId: string): { ops: SheetOp[]; error?: string } {
  const job = sheet.jobs.find((j) => j.id === jobId)
  if (!job || job.status !== 'offered') return { ops: [], error: 'La oferta ya no está abierta' }
  const current = acceptedJob(sheet)
  if (current) return { ops: [], error: `Ya hay un trabajo aceptado: ${jobName(current)}` }
  return {
    ops: [
      { op: 'updateJob', id: job.id, patch: { status: 'accepted' } },
      ...sheet.jobs
        .filter((j) => j.id !== job.id && j.status === 'offered' && j.offeredTurn === sheet.turn)
        .map((j): SheetOp => ({ op: 'updateJob', id: j.id, patch: { status: 'rejected' } })),
    ],
  }
}

export const rejectOps = (jobId: string): SheetOp[] => [
  { op: 'updateJob', id: jobId, patch: { status: 'rejected' } },
]

/**
 * Cierra el trabajo tras su batalla: se intentó (Danger Pay al fallar, §3.3) y queda cumplido o
 * fallido. Si era de un contacto, guarda su Benefit si aún no lo tenía, se cumpla o no (p.83).
 */
export function closeJobOps(sheet: CampaignSheet, jobId: string, success: boolean, turn: number): SheetOp[] {
  const job = sheet.jobs.find((j) => j.id === jobId)
  if (!job || job.status !== 'accepted') return []
  const ops: SheetOp[] = [
    {
      op: 'updateJob',
      id: job.id,
      patch: { status: success ? 'done' : 'failed', attempted: true, resolvedTurn: turn },
    },
  ]
  ops.push(...fixBenefitOps(sheet, job, job.benefits))
  return ops
}

export type PatronStatusAction =
  | { kind: 'add-contact' }
  | { kind: 'one-time' }
  | { kind: 'already-contact' }
  | { kind: 'rival' }
  | { kind: 'none' }

/** Qué pasa con el Patrón tras el trabajo («Resolve Patron Status», p.119). */
export function patronStatus(sheet: CampaignSheet, job: JobOffer): PatronStatusAction {
  if (job.status === 'done') {
    if (job.patronId && sheet.patrons.some((p) => p.id === job.patronId)) return { kind: 'already-contact' }
    if (jobHas(job, 'One-time Contract')) return { kind: 'one-time' }
    return { kind: 'add-contact' }
  }
  if (job.status === 'failed' && jobHas(job, 'Vengeful')) return { kind: 'rival' }
  return { kind: 'none' }
}

/** Añade el Patrón de un trabajo cumplido a los contactos en el mundo actual (p.119). */
export function addContactOps(sheet: CampaignSheet, job: JobOffer, newId: () => string): SheetOp[] {
  const id = newId()
  return [
    {
      op: 'addPatron',
      patron: {
        id,
        type: job.patronType,
        worldId: sheet.currentWorldId ?? job.worldId,
        persistent: jobHas(job, 'Persistent'),
        ...(job.patronName ? { name: job.patronName } : {}),
        ...(job.benefits ? { benefit: job.benefits } : {}),
      },
    },
    { op: 'updateJob', id: job.id, patch: { patronId: id } },
  ]
}

/**
 * Vengeful: si la misión falla, el Patrón se convierte en Rival (Conditions, pp.83-84). El tipo de enemigo queda
 * «Por determinar» (decisión de lectura 3); si era un contacto, deja de serlo.
 */
export function vengefulOps(sheet: CampaignSheet, job: JobOffer, newId: () => string): SheetOp[] {
  const ops: SheetOp[] = [
    {
      op: 'addRival',
      rival: {
        id: newId(),
        name: job.patronName ?? '',
        enemyType: UNDETERMINED,
        worldId: sheet.currentWorldId ?? job.worldId,
        tracked: false,
        notes: `Era el Patrón ${job.patronType} (Vengeful)`,
      },
    },
  ]
  if (job.patronId && sheet.patrons.some((p) => p.id === job.patronId))
    ops.push({ op: 'removePatron', id: job.patronId })
  return ops
}

/**
 * Al empezar el turno `turn`: las ofertas abiertas con el plazo vencido caducan, sin cobro. Un
 * trabajo aceptado que caduca cuenta como fracaso (p.83): con Vengeful, el Patrón se hace Rival.
 */
export function turnStartJobOps(
  sheet: CampaignSheet,
  turn: number,
  newId: () => string,
): { ops: SheetOp[]; lines: string[] } {
  const ops: SheetOp[] = []
  const lines: string[] = []
  for (const j of sheet.jobs) {
    if ((j.status !== 'offered' && j.status !== 'accepted') || j.deadlineTurn === undefined) continue
    if (j.deadlineTurn >= turn) continue
    ops.push({ op: 'updateJob', id: j.id, patch: { status: 'expired' } })
    if (j.status === 'accepted' && jobHas(j, 'Vengeful')) {
      ops.push(...vengefulOps(sheet, j, newId))
      lines.push(`${jobName(j)} (Vengeful) se convierte en Rival`)
    }
  }
  return { ops, lines }
}

/**
 * Antes de llegar a un mundo nuevo: los Rivales y contactos sin mundo (de la Creación, si no se
 * anotó el mundo inicial) se quedan en el mundo que dejáis. Así, al viajar, los contactos no
 * Persistent se quedan atrás y los Rivales solo os siguen si lo dice su tirada (p.72). Sin mundo
 * anotado, se crea uno («Mundo inicial») para ello.
 */
export function pinWorldlessOps(sheet: CampaignSheet, newId: () => string): SheetOp[] {
  const rivals = sheet.rivals.filter((r) => !r.worldId)
  const patrons = sheet.patrons.filter((p) => !p.worldId)
  if (!rivals.length && !patrons.length) return []
  const ops: SheetOp[] = []
  let worldId = sheet.currentWorldId
  if (!worldId) {
    worldId = newId()
    ops.push({
      op: 'addWorld',
      world: { id: worldId, name: 'Mundo inicial', traits: [], licence: 'none', invaded: false },
    })
  }
  for (const r of rivals) ops.push({ op: 'updateRival', id: r.id, patch: { worldId } })
  for (const p of patrons) ops.push({ op: 'updatePatron', id: p.id, patch: { worldId } })
  return ops
}

/**
 * Viaje (p.72): las ofertas abiertas de Patrones Persistent os siguen al mundo nuevo; las demás
 * caducan, incluidas las «Any time.».
 */
export function travelJobOps(sheet: CampaignSheet, worldId: string): SheetOp[] {
  return sheet.jobs
    .filter((j) => j.status === 'offered' || j.status === 'accepted')
    .map((j): SheetOp =>
      jobIsPersistent(sheet, j)
        ? { op: 'updateJob', id: j.id, patch: { worldId } }
        : { op: 'updateJob', id: j.id, patch: { status: 'expired' } },
    )
}

/** Estado del plazo de una oferta en el turno dado (para la tarjeta del mundo y los avisos). */
export function jobDeadline(
  job: Pick<JobOffer, 'deadlineTurn' | 'rolled'>,
  turn: number,
): { late: boolean; label: string } {
  const d = job.deadlineTurn
  if (d === undefined)
    return { late: false, label: job.rolled?.includes('timeFrame') ? 'Sin plazo' : 'Plazo sin tirar' }
  if (d < turn) return { late: true, label: `Caducado (era hasta el turno ${d})` }
  if (d === turn) return { late: false, label: 'Vence este turno' }
  const more = d - turn
  return { late: false, label: `Hasta el turno ${d} (este y ${more} más)` }
}

export const JOB_STATUS_LABELS: Record<JobOffer['status'], string> = {
  offered: 'Ofrecido',
  accepted: 'Aceptado',
  rejected: 'Rechazado',
  done: 'Cumplido',
  failed: 'Fallido',
  expired: 'Caducado',
}

/** «+3, paga con 2 dados». */
export function dangerPayLabel(job: Pick<JobOffer, 'dangerPay' | 'payRollTwice' | 'rolled'>): string {
  if (!job.rolled?.includes('dangerPay') && !job.dangerPay) return 'sin tirar'
  return `+${job.dangerPay}${job.payRollTwice ? ', paga con 2 dados' : ''}`
}
