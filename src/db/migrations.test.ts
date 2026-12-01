import Dexie from 'dexie'
import { describe, expect, it } from 'vitest'
import { campaignSchema } from './backup'
import { FpcDb } from './db'
import fixtureV1 from './fixtures/backup-v1.json'
import { migrateCampaignV1toV2, migrateCampaignV2toV3 } from './migrations'

describe('migración v1 → v2', () => {
  it('función pura: añade la hoja vacía, conserva lo que había y valida', () => {
    const v2 = migrateCampaignV1toV2(fixtureV1.campaign)
    expect(v2).toMatchObject({
      id: fixtureV1.campaign.id,
      name: 'Nova Rest',
      turn: 2,
      schemaVersion: 2,
      settings: { ...fixtureV1.campaign.settings, automation: false },
      crew: [],
      credits: 0,
      starsOfTheStory: { timeToGo: false, rainyDay: false },
    })
    expect(campaignSchema.parse(migrateCampaignV2toV3(v2))).toMatchObject({ schemaVersion: 3, jobs: [] })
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
    expect(campaign).toMatchObject({
      schemaVersion: 3,
      crew: [],
      jobs: [],
      settings: { automation: false },
    })
    expect(await db.log.count()).toBe(fixtureV1.log.length)
    await db.delete()
  })
})

describe('migración v2 → v3 (ofertas de trabajo)', () => {
  it('Dexie: una base de datos v3 se actualiza con la misma función que las copias', async () => {
    const fixtureV3 = (await import('./fixtures/backup-v3.json')).default
    const name = 'migrate-v3'
    const old = new Dexie(name)
    old.version(3).stores({
      campaigns: 'id, name, updatedAt',
      turnProgress: '[campaignId+turn], campaignId',
      log: 'id, campaignId, [campaignId+turn], at',
      settings: 'key',
      battles: 'id, campaignId, turn',
    })
    await old.table('campaigns').put(fixtureV3.campaign)
    await old.table('log').bulkPut(fixtureV3.log)
    old.close()

    const db = new FpcDb(name)
    const [campaign] = await db.campaigns.toArray()
    expect(campaignSchema.parse(campaign)).toMatchObject({ schemaVersion: 3 })
    expect(campaign!.patrons.map((p) => p.id)).toEqual(['P1', 'P3'])
    expect(campaign!.jobs.map((j) => j.id)).toEqual(['P1-job', 'P2-job'])
    const log = await db.log.toArray()
    expect(log.filter((e) => e.patch).map((e) => e.id.slice(-4))).toEqual(['E004'])
    await db.delete()
  })

  it('función pura: no toca una campaña que ya es v3', () => {
    const c = { schemaVersion: 3, patrons: [{ id: 'P', type: 'Por determinar' }] }
    expect(migrateCampaignV2toV3(c, new Set(['P']))).toBe(c)
  })
})
