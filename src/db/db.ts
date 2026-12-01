/**
 * Base de datos IndexedDB (spec §11.1).
 */
import Dexie, { type Table } from 'dexie'
import {
  migrateCampaignV1toV2,
  migrateCampaignV2toV3,
  migrateLogEntryV2toV3,
  partBPatronIds,
} from './migrations'
import type { Battle, Campaign, LogEntry, TurnProgress } from '../store/types'

export interface SettingRow {
  key: string
  value: unknown
}

export class FpcDb extends Dexie {
  // `declare`: con useDefineForClassFields, un campo normal pisaría las tablas que crea Dexie.
  declare campaigns: Table<Campaign, string>
  declare turnProgress: Table<TurnProgress, [string, number]>
  declare log: Table<LogEntry, string>
  declare settings: Table<SettingRow, string>
  declare battles: Table<Battle, string>

  constructor(name = 'fpc') {
    super(name)
    this.version(1).stores({
      campaigns: 'id, name, updatedAt',
      turnProgress: '[campaignId+turn], campaignId',
      log: 'id, campaignId, [campaignId+turn], at',
      settings: 'key',
    })
    // v2: la campaña incluye la hoja (spec §5.4). Mismos índices; se rellenan los campos nuevos.
    this.version(2)
      .stores({})
      .upgrade((tx) =>
        tx
          .table('campaigns')
          .toCollection()
          .modify((c: Record<string, unknown>) => {
            if (c.schemaVersion === 1) Object.assign(c, migrateCampaignV1toV2(c))
          }),
      )
    // v3: asistente de batalla (spec §5.5).
    this.version(3).stores({ battles: 'id, campaignId, turn' })
    // v4: ofertas de trabajo separadas de los contactos (docs/PATRON-JOBS.md §4).
    this.version(4)
      .stores({})
      .upgrade(async (tx) => {
        const log = (await tx.table('log').toArray()) as Record<string, unknown>[]
        const byCampaign = new Map<string, Record<string, unknown>[]>()
        for (const e of log) {
          const id = String(e.campaignId)
          byCampaign.set(id, [...(byCampaign.get(id) ?? []), e])
        }
        await tx
          .table('campaigns')
          .toCollection()
          .modify((c: Record<string, unknown>) => {
            const ids = partBPatronIds(byCampaign.get(String(c.id)) ?? [])
            const next = migrateCampaignV2toV3(c, ids)
            if (next === c) return
            for (const k of Object.keys(c)) if (!(k in next)) delete c[k]
            Object.assign(c, next)
          })
        await tx
          .table('log')
          .toCollection()
          .modify((e: Record<string, unknown>) => {
            if (e.patch && !migrateLogEntryV2toV3(e).patch) delete e.patch
          })
      })
  }
}
