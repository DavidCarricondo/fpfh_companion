import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { simple } from '../engine/fixtures'
import { resolveRoll } from '../engine/lookup'
import type { StepDef } from '../engine/types'
import { initialState, progressKey, resetAppStore, useAppStore } from '../store/campaign'
import type { CampaignSettings } from '../store/types'
import { useUiStore } from '../store/ui'
import { FpcDb } from './db'
import { diffState, isEmpty, loadState, startPersistence, writeChanges, type Persistence } from './persist'

const settings: CampaignSettings = {
  crewSize: 6,
  difficulty: 'normal',
  storyTrack: false,
  battleEvents: false,
  automation: false,
}
const step: StepDef = {
  id: 'post.loot',
  phase: 'post-battle',
  section: 'S',
  title: 'Botín',
  body: '',
  page: 1,
  tables: ['simple'],
}
const st = () => useAppStore.getState()

let db: FpcDb
let persistence: Persistence | undefined
let seq = 0

beforeEach(() => {
  resetAppStore()
  useUiStore.setState({ inapplicable: 'dim', lastTable: {} })
  db = new FpcDb(`test-${++seq}`)
})
afterEach(async () => {
  persistence?.stop()
  persistence = undefined
  await db.delete()
})

describe('diffState', () => {
  it('sin cambios, vacío; detecta altas, cambios y bajas por referencia', () => {
    expect(isEmpty(diffState(initialState, initialState))).toBe(true)
    const a = st().createCampaign({ name: 'A', settings })
    const s1 = st()
    st().addNote({ campaignId: a, turn: 1, text: 'x' })
    const s2 = st()
    const d = diffState(s1, s2)
    expect(d.campaigns.put.map((c) => c.id)).toEqual([a]) // updatedAt
    expect(d.log.put.map((e) => e.text)).toEqual(['x'])
    expect(d.progress.put).toEqual([])
    st().deleteCampaign(a)
    const del = diffState(s2, st())
    expect(del.campaigns.del).toEqual([a])
    expect(del.progress.del).toEqual([
      [a, 0],
      [a, 1],
    ])
    expect(del.log.del).toHaveLength(2)
  })
})

describe('persistencia en Dexie', () => {
  it('avisa de las escrituras pendientes hasta que todo está guardado', async () => {
    const seen: number[] = []
    persistence = await startPersistence(
      db,
      (e) => {
        throw e
      },
      (n) => seen.push(n),
    )
    const id = st().createCampaign({ name: 'Nova', settings })
    st().addNote({ campaignId: id, turn: 1, text: 'x' })
    expect(seen.at(-1)).toBeGreaterThan(0)
    await persistence.flush()
    expect(seen.at(-1)).toBe(0)
    expect(Math.max(...seen)).toBe(2)
  })

  it('cerrar y reabrir no pierde nada (N1.3)', async () => {
    persistence = await startPersistence(db, (e) => {
      throw e
    })
    const id = st().createCampaign({ name: 'Nova', settings })
    st().setFlag({ campaignId: id, turn: 1, flag: 'has-rivals', label: '¿Rivales?', value: true })
    const roll = st().confirmRoll({
      campaignId: id,
      turn: 1,
      step,
      markStep: true,
      table: simple,
      resolution: resolveRoll(simple, { natural: 4 }),
      source: 'manual',
      note: 'nota',
    })
    st().newTurn(id)
    useUiStore.getState().setInapplicable('hide')
    useUiStore.getState().setLastTable('post.loot', 'simple')
    await persistence.flush()
    const before = { campaigns: st().campaigns, progress: st().progress, log: st().log }

    // "Reabrir": store vacío y otra conexión a la misma base.
    persistence.stop()
    resetAppStore()
    useUiStore.setState({ inapplicable: 'dim', lastTable: {} })
    const reopened = new FpcDb(db.name)
    persistence = await startPersistence(reopened, (e) => {
      throw e
    })
    expect({ campaigns: st().campaigns, progress: st().progress, log: st().log }).toEqual(before)
    expect(st().log.find((e) => e.id === roll)!.note).toBe('nota')
    expect(st().campaigns[id]!.turn).toBe(2)
    expect(st().progress[progressKey(id, 2)]!.flags).toEqual({ 'has-rivals': true })
    expect(useUiStore.getState()).toMatchObject({
      inapplicable: 'hide',
      lastTable: { 'post.loot': 'simple' },
    })
    reopened.close()
  })

  it('deshacer y borrar también se guardan', async () => {
    persistence = await startPersistence(db, (e) => {
      throw e
    })
    const id = st().createCampaign({ name: 'A', settings })
    const n = st().addNote({ campaignId: id, turn: 1, text: 'x' })
    st().undoEntry(n)
    await persistence.flush()
    expect((await db.log.get(n))!.undone).toBe(true)
    st().deleteCampaign(id)
    await persistence.flush()
    expect(await loadState(db)).toEqual({ campaigns: {}, progress: {}, log: [], battles: {} })
  })

  it('la escritura es atómica: si falla una parte, no se guarda nada', async () => {
    const id = st().createCampaign({ name: 'A', settings })
    const ch = diffState(initialState, st())
    // Un registro de progreso sin clave válida hace fallar la transacción entera.
    ch.progress.put.push({ campaignId: id, turn: undefined as unknown as number, checked: {}, flags: {} })
    await expect(writeChanges(db, ch)).rejects.toThrow()
    expect(await db.campaigns.count()).toBe(0)
    expect(await db.log.count()).toBe(0)
  })

  it('un error de escritura se avisa sin romper la cola', async () => {
    const errors: unknown[] = []
    persistence = await startPersistence(db, (e) => errors.push(e))
    db.close()
    st().createCampaign({ name: 'A', settings })
    await persistence.flush()
    expect(errors).toHaveLength(1)
  })
})
