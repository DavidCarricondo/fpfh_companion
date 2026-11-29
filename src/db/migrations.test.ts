import Dexie from 'dexie'
import { describe, expect, it } from 'vitest'
import { campaignSchema } from './backup'
import { FpcDb } from './db'
import fixtureV1 from './fixtures/backup-v1.json'
import { migrateCampaignV1toV2 } from './migrations'

describe('migración v1 → v2', () => {
  it('función pura: añade la hoja vacía, conserva lo que había y valida', () => {
    const v2 = migrateCampaignV1toV2(fixtureV1.campaign)
    expect(campaignSchema.parse(v2)).toMatchObject({
      id: fixtureV1.campaign.id,
      name: 'Nova Rest',
      turn: 2,
      schemaVersion: 2,
      settings: { ...fixtureV1.campaign.settings, automation: false },
      crew: [],
      credits: 0,
      starsOfTheStory: { timeToGo: false, rainyDay: false },
    })
    // Idempotente sobre lo que ya existe.
    expect(migrateCampaignV1toV2(v2)).toEqual(v2)
  })

  it('Dexie: una base de datos v1 se actualiza al abrirla sin perder el diario', async () => {
    const name = 'migrate-v1'
    const old = new Dexie(name)
    old.version(1).stores({
      campaigns: 'id, name, updatedAt',
      turnProgress: '[campaignId+turn], campaignId',
      log: 'id, campaignId, [campaignId+turn], at',
      settings: 'key',
    })
    await old.table('campaigns').put(fixtureV1.campaign)
    await old.table('log').bulkPut(fixtureV1.log)
    old.close()

    const db = new FpcDb(name)
    const [campaign] = await db.campaigns.toArray()
    expect(campaignSchema.safeParse(campaign).success).toBe(true)
    expect(campaign).toMatchObject({ schemaVersion: 2, crew: [], settings: { automation: false } })
    expect(await db.log.count()).toBe(fixtureV1.log.length)
    await db.delete()
  })
})
