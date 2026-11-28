/**
 * Base de datos IndexedDB (spec §11.1).
 */
import Dexie, { type Table } from 'dexie'
import type { Campaign, LogEntry, TurnProgress } from '../store/types'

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

  constructor(name = 'fpc') {
    super(name)
    this.version(1).stores({
      campaigns: 'id, name, updatedAt',
      turnProgress: '[campaignId+turn], campaignId',
      log: 'id, campaignId, [campaignId+turn], at',
      settings: 'key',
    })
  }
}
