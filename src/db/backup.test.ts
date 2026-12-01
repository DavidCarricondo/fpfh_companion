import { describe, expect, it } from 'vitest'
import { createUlid } from '../lib/ulid'
import {
  backupFileName,
  BackupError,
  buildBackup,
  duplicateCampaign,
  migrate,
  parseBackup,
  SCHEMA_VERSION,
} from './backup'
import fixtureV1 from './fixtures/backup-v1.json'

const v1 = JSON.stringify(fixtureV1)

describe('copias de seguridad', () => {
  it('fixture de la versión 1: migra a la actual y valida', () => {
    const [data] = parseBackup(v1)
    expect(data!.campaign).toMatchObject({ name: 'Nova Rest', turn: 2 })
    expect(data!.turnProgress).toHaveLength(3)
    expect(data!.log).toHaveLength(4)
    expect(SCHEMA_VERSION).toBe(4)
    // v1 → v2: la hoja queda vacía para rellenar y los automatismos, desactivados (§9.2).
    expect(data!.campaign).toMatchObject({
      schemaVersion: 3,
      credits: 0,
      crew: [],
      stash: [],
      rivals: [],
      settings: { crewSize: 6, automation: false },
    })
  })

  it('migración v1 → v2 de una copia con varias campañas', () => {
    const many = {
      app: 'fpc',
      schemaVersion: 1,
      exportedAt: fixtureV1.exportedAt,
      campaigns: [
        {
          campaign: fixtureV1.campaign,
          turnProgress: fixtureV1.turnProgress,
          log: fixtureV1.log,
          battles: [],
        },
      ],
    }
    const [data] = parseBackup(JSON.stringify(many))
    expect(data!.campaign.schemaVersion).toBe(3)
    expect(data!.log).toEqual(parseBackup(v1)[0]!.log)
  })

  it('ida y vuelta: buildBackup → parseBackup, de una y de varias campañas', () => {
    const [data] = parseBackup(v1)
    const one = buildBackup([data!], '2026-11-28T00:00:00.000Z')
    expect(JSON.parse(one)).toMatchObject({
      app: 'fpc',
      schemaVersion: 4,
      campaign: { id: data!.campaign.id },
    })
    expect(parseBackup(one)).toEqual([data])

    const other = {
      ...data!,
      campaign: { ...data!.campaign, id: 'B', name: 'Otra' },
      turnProgress: [],
      log: [],
    }
    const many = buildBackup([data!, other], '2026-11-28T00:00:00.000Z')
    expect(JSON.parse(many).campaigns).toHaveLength(2)
    expect(parseBackup(many).map((d) => d.campaign.id)).toEqual([data!.campaign.id, 'B'])
  })

  it('errores legibles', () => {
    expect(() => parseBackup('no json')).toThrow('no es JSON')
    expect(() => parseBackup('{"app":"otra"}')).toThrow('no es una copia')
    expect(() => parseBackup('{"app":"fpc"}')).toThrow('no indica su versión')
    expect(() => parseBackup(JSON.stringify({ ...fixtureV1, schemaVersion: 99 }))).toThrow('más nueva')
    expect(() => parseBackup(JSON.stringify({ ...fixtureV1, schemaVersion: 0 }))).toThrow(
      'No se puede migrar',
    )
    expect(() =>
      parseBackup(JSON.stringify({ ...fixtureV1, campaign: { ...fixtureV1.campaign, turn: -1 } })),
    ).toThrow(/campaign\.turn/)
    const mixed = { ...fixtureV1, log: [{ ...fixtureV1.log[0], campaignId: 'otra' }] }
    expect(() => parseBackup(JSON.stringify(mixed))).toThrow('mezcla datos')
    expect(() => parseBackup('[]')).toThrow(BackupError)
  })

  it('migrate aplica cada salto en orden y sube schemaVersion', () => {
    const steps = {
      1: (r: Record<string, unknown>) => ({ ...r, a: 1 }),
      2: (r: Record<string, unknown>) => ({ ...r, b: (r.a as number) + 1 }),
    }
    expect(migrate({ schemaVersion: 1 }, steps, 3)).toEqual({ schemaVersion: 3, a: 1, b: 2 })
    expect(migrate({ schemaVersion: 3 }, steps, 3)).toEqual({ schemaVersion: 3 })
  })

  it('duplicar: ids nuevos, encadenado y orden conservados, sin marca de copia', () => {
    const [data] = parseBackup(v1)
    const withBackup = { ...data!, campaign: { ...data!.campaign, lastBackup: { turn: 2, at: 'x' } } }
    let t = 2_000_000_000_000
    const newId = createUlid({ now: () => t++, random: () => Array(16).fill(0) as number[] })
    const dup = duplicateCampaign(withBackup, newId, 'Nova Rest (copia)')
    expect(dup.campaign.id).not.toBe(data!.campaign.id)
    expect(dup.campaign.name).toBe('Nova Rest (copia)')
    expect(dup.campaign.lastBackup).toBeUndefined()
    expect(dup.turnProgress.every((p) => p.campaignId === dup.campaign.id)).toBe(true)
    expect(dup.log.every((e) => e.campaignId === dup.campaign.id)).toBe(true)
    expect(dup.log[2]!.parentId).toBe(dup.log[1]!.id)
    expect(dup.log.map((e) => e.text)).toEqual(data!.log.map((e) => e.text))
    expect([...dup.log].sort((a, b) => (a.id < b.id ? -1 : 1))).toEqual(dup.log)
  })

  it('nombre de archivo', () => {
    const [data] = parseBackup(v1)
    const d = new Date(2026, 10, 28)
    expect(backupFileName([data!], d)).toBe('fpc-backup-nova-rest-2026-11-28.json')
    expect(backupFileName([data!, data!], d)).toBe('fpc-backup-todas-2026-11-28.json')
  })
})

describe('copias de la versión 2 (v3: batallas)', () => {
  it('fixture v2: migra a v3 con la lista de batallas y valida', async () => {
    const fixtureV2 = (await import('./fixtures/backup-v2.json')).default
    const [data] = parseBackup(JSON.stringify(fixtureV2))
    expect(data!.campaign).toMatchObject({ name: 'Nova Rest', schemaVersion: 3, jobs: [] })
    expect(data!.battles).toEqual([])
    const { battles: _b, ...noBattles } = fixtureV2
    expect(parseBackup(JSON.stringify(noBattles))[0]!.battles).toEqual([])
    expect(migrate({ ...fixtureV2 }).schemaVersion).toBe(4)
  })
})

describe('copias de la versión 3 (ofertas de trabajo separadas de los contactos)', () => {
  it('fixture v3: los trabajos pasan a ofertas y los Patrones de Find a Patron dejan de ser contactos', async () => {
    const fixtureV3 = (await import('./fixtures/backup-v3.json')).default
    const [data] = parseBackup(JSON.stringify(fixtureV3))
    const c = data!.campaign
    expect(c.schemaVersion).toBe(3)
    // P1 sigue siendo contacto, sin `job`; P3 (de la creación) también. P2 (Find a Patron) pasa a oferta.
    expect(c.patrons.map((p) => p.id)).toEqual(['P1', 'P3'])
    expect(c.patrons[0]).not.toHaveProperty('job')
    expect(c.jobs).toEqual([
      {
        id: 'P1-job',
        patronId: 'P1',
        patronType: 'Corporation',
        patronName: 'Mr. X',
        worldId: 'W1',
        offeredTurn: 4, // 5 − 2 + 1
        deadlineTurn: 5,
        dangerPay: 2,
        conditions: 'Vengeful',
        status: 'offered',
        rolled: ['patron', 'dangerPay', 'timeFrame', 'benefits', 'hazards', 'conditions'],
      },
      {
        id: 'P2-job',
        patronType: 'Por determinar',
        worldId: 'W1',
        offeredTurn: 4,
        dangerPay: 0,
        status: 'offered',
      },
    ])
    // Las entradas que tocaban `patrons` pierden el parche (no se pueden revertir); las demás, no.
    const patch = (id: string) => data!.log.find((e) => e.id.endsWith(id))!.patch
    expect(patch('E002')).toBeUndefined()
    expect(patch('E003')).toBeUndefined()
    expect(patch('E004')).toBeDefined()
    expect(data!.log).toHaveLength(4)
  })
})
