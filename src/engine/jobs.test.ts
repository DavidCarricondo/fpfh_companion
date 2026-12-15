import { describe, expect, it } from 'vitest'
import { battleJob, jobComplete, JOB_PARTS, UNDETERMINED, type JobOffer, type Patron } from './campaign'
import { sheet } from './fixtures'
import {
  acceptOps,
  addContactOps,
  closeJobOps,
  jobPartOp,
  jobRollModifier,
  jobThreshold,
  newOffer,
  patronStatus,
  pinWorldlessOps,
  rejectOps,
  startingPatronOffers,
  travelJobOps,
  turnStartJobOps,
  vengefulOps,
} from './jobs'
import { runOps } from './sheet'
import { stateFlags, worldStartPlan } from './automation'
import { localPatrons, localRivals } from './campaign'

const offer = (id: string, over: Partial<JobOffer> = {}): JobOffer => ({
  id,
  patronType: 'Corporation',
  worldId: 'w',
  offeredTurn: 3,
  dangerPay: 2,
  status: 'offered',
  ...over,
})
const contact = (id: string, over: Partial<Patron> = {}): Patron => ({
  id,
  type: 'Corporation',
  worldId: 'w',
  persistent: false,
  ...over,
})
let seq = 0
const newId = () => `n${++seq}`
const worlds = [
  { id: 'w', name: 'Nova', traits: [], licence: 'none' as const, invaded: false },
  { id: 'x', name: 'Lejos', traits: [], licence: 'none' as const, invaded: false },
]

describe('trabajos de Patrón (docs/PATRON-JOBS.md)', () => {
  it('umbrales de Benefits, Hazards y Conditions según el tipo de Patrón (p.83)', () => {
    expect(jobThreshold('Local Government', 'benefits')).toBe(8)
    expect(jobThreshold('Wealthy Individual', 'benefits')).toBe(5)
    expect(jobThreshold('Wealthy Individual', 'hazards')).toBe(8)
    expect(jobThreshold('Secretive Group', 'hazards')).toBe(5)
    expect(jobThreshold('Corporation', 'conditions')).toBe(5)
    expect(jobThreshold('Corporation', 'benefits')).toBe(8)
  })

  it('modificadores propuestos: +1 Danger Pay con Corporation y +1 Time Frame con Secretive Group', () => {
    expect(jobRollModifier(offer('j'), 'danger-pay')).toEqual({ value: 1, label: 'Corporation' })
    expect(jobRollModifier(offer('j'), 'time-frame')).toBeUndefined()
    expect(jobRollModifier(offer('j', { patronType: 'Secretive Group' }), 'time-frame')).toEqual({
      value: 1,
      label: 'Secretive Group',
    })
    expect(jobRollModifier(undefined, 'danger-pay')).toBeUndefined()
  })

  it('aceptar rechaza la otra oferta del turno; solo un trabajo aceptado a la vez', () => {
    const s = sheet({
      jobs: [offer('a'), offer('b', { patronType: 'Local Government' }), offer('c', { offeredTurn: 2 })],
    })
    const r = runOps(s, acceptOps(s, 'a').ops)
    expect(r.next.jobs.map((j) => j.status)).toEqual(['accepted', 'rejected', 'offered'])
    expect(r.lines).toEqual(['Trabajo aceptado: Corporation', 'Oferta rechazada: Local Government'])
    expect(acceptOps(r.next, 'c').error).toBe('Ya hay un trabajo aceptado: Corporation')
    expect(runOps(s, rejectOps('b')).next.jobs[1]!.status).toBe('rejected')
  })

  it('la oferta de un contacto «Por determinar» queda pendiente de la tabla Patron', () => {
    const o = newOffer({ id: 'j', worldId: 'w', turn: 1 }, contact('p', { type: UNDETERMINED }))
    expect(o).toMatchObject({ patronId: 'p', patronType: UNDETERMINED, rolled: [] })
    expect(jobComplete({ ...o, rolled: [...JOB_PARTS] })).toBe(false)
    expect(newOffer({ id: 'k', worldId: 'w', turn: 1 }, contact('q')).rolled).toEqual(['patron'])
  })

  it('rechazar la oferta de un contacto no lo quita de los contactos', () => {
    const s = sheet({ patrons: [contact('p')], jobs: [offer('a', { patronId: 'p' })] })
    expect(runOps(s, rejectOps('a')).next.patrons).toEqual([contact('p')])
  })

  it('éxito con un Patrón nuevo: se ofrece pasar a contactos (Persistent si su Benefit lo es)', () => {
    const s = sheet({
      worlds,
      currentWorldId: 'w',
      jobs: [offer('a', { status: 'accepted', benefits: 'Persistent' })],
    })
    const closed = runOps(s, closeJobOps(s, 'a', true, 3))
    expect(closed.next.jobs[0]).toMatchObject({ status: 'done', attempted: true, resolvedTurn: 3 })
    expect(closed.lines).toEqual(['Trabajo cumplido: Corporation'])
    expect(battleJob(closed.next, 3)?.id).toBe('a')
    const job = closed.next.jobs[0]!
    expect(patronStatus(closed.next, job)).toEqual({ kind: 'add-contact' })
    const added = runOps(closed.next, addContactOps(closed.next, job, newId))
    expect(added.next.patrons).toEqual([
      expect.objectContaining({ type: 'Corporation', worldId: 'w', persistent: true, benefit: 'Persistent' }),
    ])
    expect(added.next.jobs[0]!.patronId).toBe(added.next.patrons[0]!.id)
    expect(patronStatus(added.next, added.next.jobs[0]!)).toEqual({ kind: 'already-contact' })
  })

  it('éxito con One-time Contract: no pasa a contactos', () => {
    const s = sheet({ jobs: [offer('a', { status: 'done', conditions: 'One-time Contract' })] })
    expect(patronStatus(s, s.jobs[0]!)).toEqual({ kind: 'one-time' })
  })

  it('éxito con un contacto: guarda su Benefit si aún no lo tenía', () => {
    const s = sheet({
      patrons: [contact('p')],
      jobs: [offer('a', { status: 'accepted', patronId: 'p', benefits: 'Health Insurance' })],
    })
    const r = runOps(s, closeJobOps(s, 'a', true, 3))
    expect(r.next.patrons[0]!.benefit).toBe('Health Insurance')
    expect(r.lines[1]).toBe('Patrón Corporation: Benefit Health Insurance')
  })

  it('el Benefit queda fijado en el contacto aunque el trabajo falle, sin pisar el que ya tenía', () => {
    const s = sheet({
      patrons: [contact('p')],
      jobs: [offer('a', { status: 'accepted', patronId: 'p', benefits: 'Persistent' })],
    })
    const r = runOps(s, closeJobOps(s, 'a', false, 3)).next
    expect(r.patrons[0]).toMatchObject({ benefit: 'Persistent', persistent: true })
    const had = sheet({
      patrons: [contact('p', { benefit: 'Connections' })],
      jobs: [offer('a', { status: 'accepted', patronId: 'p', benefits: 'Company Store' })],
    })
    expect(runOps(had, closeJobOps(had, 'a', true, 3)).next.patrons[0]!.benefit).toBe('Connections')
  })

  it('al tirar el Benefit de la primera oferta de un contacto, se guarda ya en el contacto', () => {
    const s = sheet({ patrons: [contact('p')], jobs: [offer('a', { patronId: 'p', rolled: ['patron'] })] })
    const { ops } = jobPartOp(s.jobs[0]!, 'benefits', 'Health Insurance', 3, s)
    const r = runOps(s, ops!).next
    expect(r.jobs[0]).toMatchObject({ benefits: 'Health Insurance', rolled: ['patron', 'benefits'] })
    expect(r.patrons[0]!.benefit).toBe('Health Insurance')
    // Un Patrón nuevo (aún no contacto) no toca los contactos.
    const n = sheet({ patrons: [contact('p')], jobs: [offer('b')] })
    expect(jobPartOp(n.jobs[0]!, 'benefits', 'Connections', 3, n).ops).toHaveLength(1)
  })

  it('fallo con Vengeful: el Patrón se convierte en Rival (y deja de ser contacto)', () => {
    const s = sheet({
      worlds,
      currentWorldId: 'w',
      jobs: [offer('a', { status: 'accepted', conditions: 'Vengeful', patronName: 'Mr. X' })],
    })
    const failed = runOps(s, closeJobOps(s, 'a', false, 3)).next
    expect(failed.jobs[0]).toMatchObject({ status: 'failed', attempted: true })
    expect(patronStatus(failed, failed.jobs[0]!)).toEqual({ kind: 'rival' })
    const r = runOps(failed, vengefulOps(failed, failed.jobs[0]!, newId))
    expect(r.next.rivals).toEqual([
      expect.objectContaining({ name: 'Mr. X', enemyType: UNDETERMINED, worldId: 'w' }),
    ])
    expect(r.next.patrons).toEqual([])

    const withContact = sheet({ patrons: [contact('p')], jobs: [{ ...failed.jobs[0]!, patronId: 'p' }] })
    expect(runOps(withContact, vengefulOps(withContact, withContact.jobs[0]!, newId)).next.patrons).toEqual(
      [],
    )
    // Sin Vengeful, el fallo no hace nada más.
    expect(patronStatus(failed, { ...failed.jobs[0]!, conditions: undefined })).toEqual({ kind: 'none' })
  })

  it('al empezar un turno caducan las ofertas vencidas; un aceptado Vengeful se hace Rival', () => {
    const s = sheet({
      turn: 4,
      jobs: [
        offer('vence', { deadlineTurn: 3 }),
        offer('sigue', { deadlineTurn: 5 }),
        offer('any', { status: 'offered' }), // «Any time.»
        offer('acc', { status: 'accepted', deadlineTurn: 4, conditions: 'Vengeful' }),
        offer('hecho', { status: 'done', deadlineTurn: 1 }),
      ],
    })
    const { ops, lines } = turnStartJobOps(s, 5, newId)
    const r = runOps(s, ops)
    expect(r.next.jobs.map((j) => j.status)).toEqual(['expired', 'offered', 'offered', 'expired', 'done'])
    expect(r.next.rivals).toHaveLength(1)
    expect(lines).toEqual(['Corporation (Vengeful) se convierte en Rival'])
    expect(r.lines).toContain('Oferta caducada: Corporation')
  })

  it('al viajar solo siguen las ofertas de Patrones Persistent (contacto o Benefit)', () => {
    const s = sheet({
      patrons: [contact('p', { persistent: true }), contact('q')],
      jobs: [
        offer('p-job', { patronId: 'p' }),
        offer('q-job', { patronId: 'q' }),
        offer('any', {}), // nuevo, «Any time.»: caduca
        offer('ben', { status: 'accepted', benefits: 'Persistent' }),
        offer('old', { status: 'rejected' }),
      ],
    })
    const r = runOps(s, travelJobOps(s, 'x')).next
    expect(r.jobs.map((j) => [j.id, j.status, j.worldId])).toEqual([
      ['p-job', 'offered', 'x'],
      ['q-job', 'expired', 'w'],
      ['any', 'expired', 'w'],
      ['ben', 'accepted', 'x'],
      ['old', 'rejected', 'w'],
    ])
  })
})

describe('Patrones y Rivales de la Creación', () => {
  const ids = () => {
    let n = 0
    return () => `id${++n}`
  }
  const created = (over: Parameters<typeof sheet>[0] = {}) =>
    sheet({
      turn: 1,
      patrons: [contact('p1', { type: UNDETERMINED, worldId: '' })],
      rivals: [{ id: 'r1', name: '', enemyType: UNDETERMINED, worldId: '', tracked: false }],
      ...over,
    })

  it('en el turno 1, cada Patrón inicial hace su oferta en el Inicio del Mundo', () => {
    const s = created()
    expect(stateFlags(s)['job-offer']).toBe(false)
    const plan = worldStartPlan(s, ids())
    expect(plan.lines).toContain(`Oferta de trabajo de tu Patrón inicial ${UNDETERMINED}`)
    const next = runOps(s, plan.ops).next
    expect(next.jobs).toEqual([
      expect.objectContaining({
        patronId: 'p1',
        patronType: UNDETERMINED,
        offeredTurn: 1,
        status: 'offered',
      }),
    ])
    // Los pasos de ofertas se abren y la oferta no se repite.
    expect(stateFlags(next)['job-offer']).toBe(true)
    expect(startingPatronOffers(next, ids())).toEqual([])
  })

  it('solo en el turno 1 y solo para contactos locales sin oferta', () => {
    expect(startingPatronOffers(created({ turn: 2 }), ids())).toEqual([])
    const s = created({
      currentWorldId: 'w2',
      worlds: [
        { id: 'w1', name: 'A', traits: [], licence: 'none', invaded: false },
        { id: 'w2', name: 'B', traits: [], licence: 'none', invaded: false },
      ],
      patrons: [contact('p1', { worldId: 'w1' }), contact('p2', { worldId: 'w2' })],
    })
    expect(startingPatronOffers(s, ids()).map((j) => j.patronId)).toEqual(['p2'])
  })

  it('al viajar sin mundo inicial anotado, los Rivales y contactos sin mundo se quedan atrás', () => {
    const s = created()
    // Sin mundo, cuentan como locales.
    expect(localRivals(s)).toHaveLength(1)
    const ops = [
      ...pinWorldlessOps(s, ids()),
      {
        op: 'addWorld' as const,
        world: { id: 'new', name: 'Nuevo', traits: [], licence: 'none' as const, invaded: false },
        makeCurrent: true,
      },
    ]
    const next = runOps(s, ops).next
    expect(next.worlds.map((w) => w.name)).toEqual(['Mundo inicial', 'Nuevo'])
    expect(next.currentWorldId).toBe('new')
    expect(localRivals(next)).toEqual([])
    expect(localPatrons(next)).toEqual([])
  })

  it('con mundo actual, se fijan en él sin crear otro', () => {
    const s = created({
      currentWorldId: 'w1',
      worlds: [{ id: 'w1', name: 'A', traits: [], licence: 'none', invaded: false }],
    })
    expect(pinWorldlessOps(s, ids())).toEqual([
      { op: 'updateRival', id: 'r1', patch: { worldId: 'w1' } },
      { op: 'updatePatron', id: 'p1', patch: { worldId: 'w1' } },
    ])
    expect(pinWorldlessOps(sheet(), ids())).toEqual([])
  })
})
