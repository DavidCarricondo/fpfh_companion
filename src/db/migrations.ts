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
