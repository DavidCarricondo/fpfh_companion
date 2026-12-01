/**
 * Migraciones de datos (spec §11.2): funciones puras `n → n+1`, compartidas por la base de datos
 * (Dexie `upgrade`) y por la importación de copias.
 */
import { emptySheet } from '../engine/campaign'

type Raw = Record<string, unknown>

/**
 * v1 → v2: la campaña crece con la hoja (tripulación, nave, Stash…), que queda vacía para
 * rellenar. Los automatismos empiezan desactivados: la v1 no sabía nada del estado y deducir
 * los flags de una hoja vacía contradiría lo que el jugador ya había marcado.
 */
export function migrateCampaignV1toV2(campaign: Raw): Raw {
  const settings = (campaign.settings ?? {}) as Raw
  return {
    ...emptySheet(),
    ...campaign,
    settings: { ...settings, automation: settings.automation ?? false },
    schemaVersion: 2,
  }
}

/**
 * Copia v2 → v3: llegan las batallas (v3). Las copias v2 ya reservaban `battles` (vacío); se
 * asegura que exista. El diario gana campos opcionales, así que no cambia.
 */
export function migrateBackupV2toV3(raw: Raw): Raw {
  const one = (d: Raw): Raw => ({ ...d, battles: Array.isArray(d.battles) ? d.battles : [] })
  if (Array.isArray(raw.campaigns)) return { ...raw, campaigns: (raw.campaigns as Raw[]).map(one) }
  return one(raw)
}

/** Una copia de seguridad v1 (una campaña o varias) → v2. El diario y el progreso no cambian. */
export function migrateBackupV1toV2(raw: Raw): Raw {
  const one = (d: Raw): Raw => ({ ...d, campaign: migrateCampaignV1toV2(d.campaign as Raw) })
  if (Array.isArray(raw.campaigns)) return { ...raw, campaigns: (raw.campaigns as Raw[]).map(one) }
  return one(raw)
}

// --- v3: ofertas de trabajo separadas de los contactos (docs/PATRON-JOBS.md §4) -----------------

const UNDETERMINED_PATRON = 'Por determinar'

interface RawPatch {
  forward?: { op: string; path: (string | number)[]; value?: unknown }[]
  inverse?: { op: string; path: (string | number)[]; value?: unknown }[]
}

/**
 * Ids de los Patrones que anotó un Find a Patron con éxito (parte B, ya corregida): son ofertas,
 * no contactos. Se reconocen por el parche de su check en el diario.
 */
export function partBPatronIds(log: readonly Raw[]): Set<string> {
  const ids = new Set<string>()
  for (const e of log) {
    if ((e.check as Raw | undefined)?.id !== 'find-patron' || e.undone) continue
    for (const p of (e.patch as RawPatch | undefined)?.forward ?? []) {
      const v = p.value as Raw | undefined
      if (p.op === 'add' && p.path[0] === 'patrons' && p.path.length === 2 && typeof v?.id === 'string')
        ids.add(v.id)
    }
  }
  return ids
}

/**
 * Campaña v2 → v3: cada `Patron.job` pasa a `jobs` (oferta abierta de ese contacto) y los Patrones
 * «Por determinar» sin trabajo que creó Find a Patron (`partB`) pasan a ser ofertas nuevas del
 * turno actual. `Patron` ya no lleva `job`.
 */
export function migrateCampaignV2toV3(campaign: Raw, partB: ReadonlySet<string> = new Set()): Raw {
  if (campaign.schemaVersion !== 2) return campaign
  const turn = typeof campaign.turn === 'number' ? campaign.turn : 1
  const patrons: Raw[] = []
  const jobs: Raw[] = Array.isArray(campaign.jobs) ? [...(campaign.jobs as Raw[])] : []
  for (const raw of (campaign.patrons as Raw[] | undefined) ?? []) {
    const { job, ...patron } = raw as Raw & { job?: Raw }
    const id = String(patron.id)
    if (job) {
      const deadline = Number(job.deadlineTurn)
      const time = Number(job.timeTurns)
      jobs.push({
        id: `${id}-job`,
        patronId: id,
        patronType: patron.type,
        ...(patron.name ? { patronName: patron.name } : {}),
        worldId: patron.worldId ?? '',
        offeredTurn: Math.max(1, deadline - (Number.isFinite(time) ? time : 1) + 1),
        deadlineTurn: deadline,
        dangerPay: job.dangerPay ?? 0,
        ...(job.benefits ? { benefits: job.benefits } : {}),
        ...(job.hazards ? { hazards: job.hazards } : {}),
        ...(job.conditions ? { conditions: job.conditions } : {}),
        status: 'offered',
        rolled: ['patron', 'dangerPay', 'timeFrame', 'benefits', 'hazards', 'conditions'],
      })
      patrons.push(patron)
    } else if (patron.type === UNDETERMINED_PATRON && partB.has(id)) {
      jobs.push({
        id: `${id}-job`,
        patronType: UNDETERMINED_PATRON,
        ...(patron.name ? { patronName: patron.name } : {}),
        worldId: patron.worldId ?? '',
        offeredTurn: Math.max(1, turn),
        dangerPay: 0,
        status: 'offered',
      })
    } else patrons.push(patron)
  }
  return { ...campaign, patrons, jobs, schemaVersion: 3 }
}

/**
 * Las entradas antiguas que cambiaron `patrons` llevan parches con índices y `job` del modelo
 * anterior: ya no se pueden aplicar al revés. Se quita el parche (la entrada sigue en el diario,
 * pero deshacerla ya no revierte la hoja).
 */
export function migrateLogEntryV2toV3(entry: Raw): Raw {
  const patch = entry.patch as RawPatch | undefined
  if (!patch) return entry
  const touches = [...(patch.forward ?? []), ...(patch.inverse ?? [])].some((p) => p.path[0] === 'patrons')
  if (!touches) return entry
  const { patch: _drop, ...rest } = entry
  return rest
}

/** Copia v3 → v4: la campaña pasa a v3 (ofertas de trabajo) y el diario pierde los parches de Patrones. */
export function migrateBackupV3toV4(raw: Raw): Raw {
  const one = (d: Raw): Raw => {
    const log = Array.isArray(d.log) ? (d.log as Raw[]) : []
    return {
      ...d,
      campaign: migrateCampaignV2toV3(d.campaign as Raw, partBPatronIds(log)),
      log: log.map(migrateLogEntryV2toV3),
    }
  }
  if (Array.isArray(raw.campaigns)) return { ...raw, campaigns: (raw.campaigns as Raw[]).map(one) }
  return one(raw)
}
