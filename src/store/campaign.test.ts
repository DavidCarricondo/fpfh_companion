import { beforeEach, describe, expect, it } from 'vitest'
import { multi, simple } from '../engine/fixtures'
import { resolveRoll } from '../engine/lookup'
import type { StepDef } from '../engine/types'
import { canUndo, progressKey, resetAppStore, useAppStore } from './campaign'
import type { CampaignSettings } from './types'

const settings: CampaignSettings = {
  crewSize: 4,
  difficulty: 'normal',
  storyTrack: false,
  battleEvents: true,
  automation: false,
}

const step = (over: Partial<StepDef> = {}): StepDef => ({
  id: 'world.tasks.explore',
  phase: 'world',
  section: '2.2',
  title: 'Explorar',
  body: '',
  page: 78,
  tables: ['simple'],
  ...over,
})

const st = () => useAppStore.getState()
const progress = (id: string, turn = 1) => st().progress[progressKey(id, turn)]!

describe('store de campaña', () => {
  beforeEach(() => resetAppStore())

  it('crear campaña: turno 1, progreso de creación y turno, entrada en el diario', () => {
    const id = st().createCampaign({ name: '  Nova  ', settings })
    expect(st().campaigns[id]).toMatchObject({
      name: 'Nova',
      turn: 1,
      schemaVersion: 3,
      settings,
      crew: [],
      credits: 0,
    })
    expect(st().progress[progressKey(id, 0)]).toBeDefined()
    expect(progress(id)).toBeDefined()
    expect(st().log).toHaveLength(1)
    expect(st().log[0]).toMatchObject({ kind: 'state-change', text: 'Campaña creada: Nova', turn: 0 })
  })

  it('renombrar escribe en el diario; borrar elimina todo', () => {
    const id = st().createCampaign({ name: 'A', settings })
    st().renameCampaign(id, 'B')
    st().renameCampaign(id, 'B') // sin cambios: no escribe
    expect(st().campaigns[id]!.name).toBe('B')
    expect(st().log.map((e) => e.text)).toEqual(['Campaña creada: A', 'Campaña renombrada: A → B'])
    const other = st().createCampaign({ name: 'C', settings })
    st().deleteCampaign(id)
    expect(st().campaigns[id]).toBeUndefined()
    expect(Object.keys(st().progress).every((k) => k.startsWith(other))).toBe(true)
    expect(st().log.every((e) => e.campaignId === other)).toBe(true)
  })

  it('marcar y desmarcar un paso', () => {
    const id = st().createCampaign({ name: 'A', settings })
    const s = step({ repeat: 'per-crew' })
    st().setStepSlot({ campaignId: id, turn: 1, step: s, slot: 2, value: true })
    expect(progress(id).checked[s.id]![2]).toBe(true)
    const done = st().log.at(-1)!
    expect(done).toMatchObject({ kind: 'step-done', text: 'Paso completado: Explorar (tripulante 3)' })
    st().setStepSlot({ campaignId: id, turn: 1, step: s, slot: 2, value: true }) // ya marcado
    expect(st().log).toHaveLength(2)
    st().setStepSlot({ campaignId: id, turn: 1, step: s, slot: 2, value: false })
    expect(progress(id).checked[s.id]![2]).toBe(false)
    expect(st().log.find((e) => e.id === done.id)!.undone).toBe(true)
  })

  it('flags: escribe la pregunta y la respuesta', () => {
    const id = st().createCampaign({ name: 'A', settings })
    st().setFlag({ campaignId: id, turn: 1, flag: 'traveling', label: '¿Viajas?', value: true })
    st().setFlag({ campaignId: id, turn: 1, flag: 'traveling', label: '¿Viajas?', value: true })
    expect(progress(id).flags.traveling).toBe(true)
    expect(st().log.at(-1)!.text).toBe('¿Viajas? → Sí')
    expect(st().log).toHaveLength(2)
  })

  it('confirmar una tirada marca el paso y deshacer revierte ambas cosas (F1.16)', () => {
    const id = st().createCampaign({ name: 'A', settings })
    const s = step()
    const res = resolveRoll(simple, { natural: 4, modifiers: [{ value: 1, label: 'Savvy' }] })
    const entryId = st().confirmRoll({
      campaignId: id,
      turn: 1,
      step: s,
      markStep: true,
      table: simple,
      resolution: res,
      source: 'manual',
      note: ' ojo ',
    })
    const e = st().log.find((x) => x.id === entryId)!
    expect(e).toMatchObject({
      kind: 'roll',
      phase: 'world',
      stepId: s.id,
      note: 'ojo',
      roll: { tableId: 'simple', natural: 4, total: 5, rowIndex: 1, source: 'manual' },
      checkedSlot: { stepId: s.id, slot: 0 },
    })
    expect(e.text).toContain('Simple Table')
    expect(progress(id).checked[s.id]).toEqual([true])

    // Encadenada: cuelga de la anterior y no marca nada.
    const child = st().confirmRoll({
      campaignId: id,
      turn: 1,
      table: multi,
      resolution: resolveRoll(multi, { natural: 1, column: 'a' }),
      source: 'auto',
      parentId: entryId,
    })
    expect(st().log.find((x) => x.id === child)).toMatchObject({ parentId: entryId, roll: { column: 'a' } })

    st().undoEntry(entryId)
    expect(progress(id).checked[s.id]).toEqual([false])
    expect(st().log.find((x) => x.id === entryId)!.undone).toBe(true)
    expect(st().log.find((x) => x.id === child)!.undone).toBe(true)
    st().undoEntry(entryId) // idempotente
    st().undoEntry('nope')
  })

  it('confirmar con el paso ya completo no marca nada más', () => {
    const id = st().createCampaign({ name: 'A', settings })
    const s = step()
    st().setStepSlot({ campaignId: id, turn: 1, step: s, slot: 0, value: true })
    const entryId = st().confirmRoll({
      campaignId: id,
      turn: 1,
      step: s,
      markStep: true,
      table: simple,
      resolution: resolveRoll(simple, { natural: 1 }),
      source: 'manual',
    })
    expect(st().log.find((x) => x.id === entryId)!.checkedSlot).toBeUndefined()
  })

  it('desmarcar a mano una casilla marcada por una tirada la desvincula sin anular la tirada', () => {
    const id = st().createCampaign({ name: 'A', settings })
    const s = step()
    const entryId = st().confirmRoll({
      campaignId: id,
      turn: 1,
      step: s,
      markStep: true,
      table: simple,
      resolution: resolveRoll(simple, { natural: 1 }),
      source: 'manual',
    })
    st().setStepSlot({ campaignId: id, turn: 1, step: s, slot: 0, value: false })
    const e = st().log.find((x) => x.id === entryId)!
    expect(e.undone).toBeFalsy()
    expect(e.checkedSlot).toBeUndefined()
  })

  it('notas', () => {
    const id = st().createCampaign({ name: 'A', settings })
    const n = st().addNote({ campaignId: id, turn: 1, phase: 'world', text: ' Hola ' })
    expect(st().log.find((e) => e.id === n)).toMatchObject({ kind: 'note', text: 'Hola' })
    st().setEntryNote(n, 'extra')
    expect(st().log.find((e) => e.id === n)!.note).toBe('extra')
    st().setEntryNote(n, '  ')
    expect(st().log.find((e) => e.id === n)!.note).toBeUndefined()
  })

  it('las tiradas guardan la versión del contenido', () => {
    const id = st().createCampaign({ name: 'A', settings })
    const e = st().confirmRoll({
      campaignId: id,
      turn: 1,
      table: simple,
      resolution: resolveRoll(simple, { natural: 1 }),
      source: 'manual',
    })
    expect(st().log.find((x) => x.id === e)!.contentVersion).toMatch(/^[0-9a-f]{8}$/)
  })

  it('nuevo turno: sube el contador, arrastra flags de campaña y se puede deshacer', () => {
    const id = st().createCampaign({ name: 'A', settings })
    st().setFlag({ campaignId: id, turn: 1, flag: 'has-rivals', label: 'R', value: true })
    st().setFlag({ campaignId: id, turn: 1, flag: 'traveling', label: 'V', value: true })
    const e1 = st().newTurn(id)!
    expect(st().campaigns[id]!.turn).toBe(2)
    expect(progress(id, 2).flags).toEqual({ 'has-rivals': true })
    expect(st().log.find((e) => e.id === e1)).toMatchObject({ turn: 2, text: 'Empieza el turno 2' })

    const e2 = st().newTurn(id)!
    // Solo se puede deshacer el último cambio de turno.
    expect(
      canUndo(
        st(),
        st().log.find((e) => e.id === e1)!,
      ),
    ).toBe(false)
    st().undoEntry(e1)
    expect(st().campaigns[id]!.turn).toBe(3)
    expect(st().log.find((e) => e.id === e1)!.undone).toBeFalsy()
    st().undoEntry(e2)
    expect(st().campaigns[id]!.turn).toBe(2)
    expect(
      canUndo(
        st(),
        st().log.find((e) => e.id === e1)!,
      ),
    ).toBe(true)
    expect(st().newTurn('nope')).toBeUndefined()
  })

  it('canUndo según el tipo de entrada', () => {
    const id = st().createCampaign({ name: 'A', settings })
    const created = st().log[0]!
    expect(canUndo(st(), created)).toBe(false)
    const n = st().addNote({ campaignId: id, turn: 1, text: 'x' })
    expect(
      canUndo(
        st(),
        st().log.find((e) => e.id === n)!,
      ),
    ).toBe(true)
    st().undoEntry(n)
    expect(
      canUndo(
        st(),
        st().log.find((e) => e.id === n)!,
      ),
    ).toBe(false)
  })

  it('recordBackup anota turno y fecha sin escribir en el diario', () => {
    const id = st().createCampaign({ name: 'A', settings })
    const before = st().log.length
    st().recordBackup([id, 'nope'])
    expect(st().campaigns[id]!.lastBackup).toMatchObject({ turn: 1 })
    expect(st().log).toHaveLength(before)
  })

  it('importar: añadir, sustituir y rechazar si el id ya existe', () => {
    const id = st().createCampaign({ name: 'A', settings })
    st().addNote({ campaignId: id, turn: 1, text: 'antes' })
    const data = {
      campaign: { ...st().campaigns[id]!, name: 'Importada', turn: 4 },
      turnProgress: [{ campaignId: id, turn: 4, checked: {}, flags: { invaded: true } }],
      log: [st().log[0]!],
      battles: [],
    }
    expect(() => st().importCampaign(data, 'add')).toThrow('Ya existe')
    st().importCampaign(data, 'replace')
    expect(st().campaigns[id]).toMatchObject({ name: 'Importada', turn: 4 })
    expect(st().progress[progressKey(id, 1)]).toBeUndefined()
    expect(progress(id, 4).flags).toEqual({ invaded: true })
    expect(st().log.map((e) => e.text)).toEqual([
      'Campaña creada: A',
      'Campaña importada de una copia (sustituye a la anterior)',
    ])

    st().deleteCampaign(id)
    st().importCampaign(data, 'add')
    expect(st().log.at(-1)!.text).toBe('Campaña importada de una copia')
  })

  it('hydrate ordena el diario por id', () => {
    const e = (id: string) => ({ id, campaignId: 'c', turn: 1, at: '', kind: 'note' as const, text: id })
    st().hydrate({ campaigns: {}, progress: {}, log: [e('02'), e('01')], battles: {} })
    expect(st().log.map((x) => x.id)).toEqual(['01', '02'])
  })

  it('archivar, notas de campaña y borrar todo', () => {
    const id = st().createCampaign({ name: 'A', settings })
    st().setArchived(id, true)
    st().setArchived(id, true)
    expect(st().campaigns[id]!.archived).toBe(true)
    st().setArchived(id, false)
    expect(st().campaigns[id]!.archived).toBeUndefined()
    st().setCampaignNotes(id, '  Twitch debe 3 créditos ')
    st().setCampaignNotes(id, 'Twitch debe 3 créditos')
    expect(st().campaigns[id]!.notes).toBe('Twitch debe 3 créditos')
    st().setCampaignNotes(id, '')
    expect(st().campaigns[id]!.notes).toBeUndefined()
    expect(
      st()
        .log.map((e) => e.text)
        .slice(1),
    ).toEqual([
      'Campaña archivada',
      'Campaña recuperada del archivo',
      'Notas de la campaña actualizadas',
      'Notas de la campaña actualizadas',
    ])
    st().deleteAll()
    expect(st()).toMatchObject({ campaigns: {}, progress: {}, log: [] })
  })

  it('hoja (v2): applySheet anota con parche y deshacer deja el estado idéntico', () => {
    const id = st().createCampaign({ name: 'A', settings })
    const before = st().campaigns[id]!
    const eid = st().applySheet({
      campaignId: id,
      ops: [
        { op: 'adjustCounter', counter: 'credits', amount: 5 },
        { op: 'setCounter', counter: 'storyPoints', value: 3 },
      ],
    })!
    expect(st().campaigns[id]).toMatchObject({ credits: 5, storyPoints: 3 })
    const e = st().log.find((x) => x.id === eid)!
    expect(e).toMatchObject({
      kind: 'state-change',
      text: 'Créditos: 0 → 5 · Puntos de historia: 0 → 3',
      turn: 1,
    })
    expect(e.patch?.inverse.length).toBeGreaterThan(0)
    expect(canUndo(st(), e)).toBe(true)
    st().undoEntry(eid)
    const { updatedAt: _a, ...after } = st().campaigns[id]!
    const { updatedAt: _b, ...orig } = before
    expect(after).toEqual(orig)
    // Sin cambios: no hay entrada.
    expect(
      st().applySheet({ campaignId: id, ops: [{ op: 'setCounter', counter: 'credits', value: 0 }] }),
    ).toBeUndefined()
  })

  it('hoja (v2): no se deshace una entrada si otra posterior tocó lo mismo', () => {
    const id = st().createCampaign({ name: 'A', settings })
    const first = st().applySheet({
      campaignId: id,
      ops: [{ op: 'adjustCounter', counter: 'credits', amount: 5 }],
    })!
    const other = st().applySheet({
      campaignId: id,
      ops: [{ op: 'adjustCounter', counter: 'rumors', amount: 1 }],
    })!
    const second = st().applySheet({
      campaignId: id,
      ops: [{ op: 'adjustCounter', counter: 'credits', amount: 2 }],
    })!
    const entry = (eid: string) => st().log.find((x) => x.id === eid)!
    expect(canUndo(st(), entry(first))).toBe(false)
    st().undoEntry(first)
    expect(st().campaigns[id]!.credits).toBe(7)
    expect(entry(first).undone).toBeUndefined()
    // Lo que no choca sí se puede deshacer en cualquier orden.
    expect(canUndo(st(), entry(other))).toBe(true)
    st().undoEntry(second)
    st().undoEntry(first)
    expect(st().campaigns[id]).toMatchObject({ credits: 0, rumors: 1 })
  })
})

describe('trabajos de Patrón en el store (docs/PATRON-JOBS.md)', () => {
  beforeEach(() => resetAppStore())

  const job = (id: string, over: Record<string, unknown> = {}) => ({
    id,
    patronType: 'Corporation',
    worldId: '',
    offeredTurn: 1,
    dangerPay: 2,
    status: 'offered' as const,
    ...over,
  })

  it('Nuevo turno: caducan las ofertas vencidas (Vengeful aceptado → Rival) y se deshace con el turno', () => {
    const id = st().createCampaign({ name: 'A', settings })
    st().applySheet({
      campaignId: id,
      ops: [
        { op: 'addJob', job: job('a', { deadlineTurn: 1 }) },
        { op: 'addJob', job: job('b', { deadlineTurn: 2 }) },
        { op: 'addJob', job: job('c', { status: 'accepted', deadlineTurn: 1, conditions: 'Vengeful' }) },
      ],
    })
    const e = st().newTurn(id)!
    const c = st().campaigns[id]!
    expect(c.turn).toBe(2)
    expect(c.jobs.map((j) => j.status)).toEqual(['expired', 'offered', 'expired'])
    expect(c.rivals).toEqual([expect.objectContaining({ enemyType: 'Por determinar' })])
    expect(st().log.find((x) => x.id === e)!.text).toMatch(
      /^Empieza el turno 2 — Oferta caducada: Corporation/,
    )

    st().undoEntry(e)
    expect(st().campaigns[id]!.turn).toBe(1)
    expect(st().campaigns[id]!.jobs.map((j) => j.status)).toEqual(['offered', 'offered', 'accepted'])
    expect(st().campaigns[id]!.rivals).toEqual([])
  })

  it('cerrar la batalla de Patrón cierra el trabajo aceptado (intentado; cumplido o fallido)', () => {
    const id = st().createCampaign({ name: 'A', settings })
    st().applySheet({ campaignId: id, ops: [{ op: 'addJob', job: job('a', { status: 'accepted' }) }] })
    const battle = st().startBattle({ campaignId: id, turn: 1, kind: 'patron' })
    const sid = st().finishBattle(battle, { won: false, heldTheField: false })!
    expect(st().campaigns[id]!.jobs[0]).toMatchObject({ status: 'failed', attempted: true, resolvedTurn: 1 })
    expect(st().log.find((x) => x.id === sid)!.text).toMatch(/— Trabajo fallido: Corporation$/)
    st().undoEntry(sid)
    expect(st().campaigns[id]!.jobs[0]!.status).toBe('accepted')

    // Una batalla que no es de Patrón no toca el trabajo.
    const other = st().startBattle({ campaignId: id, turn: 1, kind: 'opportunity' })
    st().finishBattle(other, { won: true, heldTheField: true })
    expect(st().campaigns[id]!.jobs[0]!.status).toBe('accepted')
  })
})
