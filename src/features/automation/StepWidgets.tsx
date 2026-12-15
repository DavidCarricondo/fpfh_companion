/**
 * Ayudas de algunos pasos de la Post-batalla (v2): experiencia y tienda de mejoras (F2.15),
 * compras y ventas (F2.16), pago de un curso de Advanced Training y lo que se cobra de un
 * trabajo de Patrón.
 */
import { useState } from 'react'
import { getTable } from '../../content'
import { courseOps, courseOptions, upgradeOps, upgradeOptions } from '../../engine/advancement'
import { allItems, battleJob, isBot, jobHas, rosterOf, type Character } from '../../engine/campaign'
import { battleXp, type XpInput } from '../../engine/checks'
import { formatStat, STAT_LABELS, type SheetOp } from '../../engine/sheet'
import type { StepDef } from '../../engine/types'
import { ulid } from '../../lib/ulid'
import { useAppStore } from '../../store/campaign'
import type { Campaign } from '../../store/types'
import { useUiStore } from '../../store/ui'
import { useApplySheet } from '../sheet/useApplySheet'
import { summarize } from '../../engine/battleSummary'
import { useTurnBattle } from '../battle/hooks'
import { JobAcceptPanel, JobRollPanel, PatronStatusPanel } from './JobPanels'
import { JobCard } from './JobTerms'
import { termDetail } from './jobText'

interface Props {
  campaign: Campaign
  turn: number
  step: StepDef
  flags: Readonly<Record<string, boolean>>
}

/** Ayuda propia de un paso, si la tiene. */
export function StepWidget(props: Props) {
  if (!props.campaign.settings.automation) return null
  switch (props.step.id) {
    case 'post.xp':
      return <XpPanel {...props} />
    case 'post.purchase':
      return <PurchasePanel {...props} />
    case 'post.training':
      return <TrainingPanel {...props} />
    case 'world.jobs.roll':
      return <JobRollPanel {...props} />
    case 'world.jobs.accept':
      return <JobAcceptPanel {...props} />
    case 'post.patrons':
      return <PatronStatusPanel {...props} />
    case 'post.pay':
      return <PayPanel {...props} />
    default:
      return null
  }
}

const box = 'space-y-3 rounded-xl border border-emerald-900 bg-emerald-950/20 p-4'

/** Cuántas entradas vivas de este paso y turno empiezan por `prefix` (número: selector estable). */
function useStepCount(campaign: Campaign, turn: number, stepId: string, prefix: string): number {
  return useAppStore(
    (s) =>
      s.log.filter(
        (e) =>
          e.campaignId === campaign.id &&
          e.turn === turn &&
          e.stepId === stepId &&
          !e.undone &&
          e.text.startsWith(prefix),
      ).length,
  )
}

interface Part {
  in: boolean
  casualty: boolean
  fled: boolean
}

function XpPanel({ campaign, turn, step, flags }: Props) {
  const apply = useApplySheet(campaign.id)
  const roster = rosterOf(campaign)
  // v3 (F3.14): con una batalla cerrada en el turno, quién fue, las bajas y los huidos salen de ella.
  const battle = useTurnBattle(campaign.id, turn)
  const done = battle?.stage === 'done' ? battle : undefined
  const summary = done ? summarize(done) : undefined
  const [parts, setParts] = useState<Record<string, Part>>({})
  const [first, setFirst] = useState(() => summary?.firstBloodBy?.id ?? '')
  const [unique, setUnique] = useState(() => summary?.uniquesKilled.find((u) => u.by)?.by?.id ?? '')
  const awarded = useStepCount(campaign, turn, step.id, 'Experiencia') > 0
  const fromBattle = (c: Character): Part | undefined => {
    if (!done || !summary) return undefined
    const b = done.crew.find((x) => x.id === c.id)
    if (!b) return { in: false, casualty: false, fled: false }
    return {
      in: true,
      casualty: b.status === 'casualty' || b.status === 'knocked-out',
      fled: summary.fledEarly.some((f) => f.id === c.id),
    }
  }
  const part = (c: Character): Part =>
    parts[c.id] ?? fromBattle(c) ?? { in: c.status === 'active', casualty: false, fled: false }
  const set = (id: string, p: Partial<Part>) =>
    setParts((x) => ({ ...x, [id]: { ...part(roster.find((c) => c.id === id)!), ...p } }))
  const award = roster
    .filter((c) => part(c).in)
    .map((c) => {
      const p = part(c)
      const input: XpInput = {
        casualty: p.casualty,
        won: !!flags['battle-won'],
        firstCasualty: first === c.id,
        killedUnique: unique === c.id,
        easy: campaign.settings.difficulty === 'easy',
        questFinale: !!flags['quest-finale'] && !!flags['battle-won'],
        fledEarly: p.fled,
      }
      return { c, ...battleXp(c, input) }
    })
  const rows = getTable('ability-increase')?.rows ?? []
  return (
    <div className="space-y-4">
      <section className={box} aria-label="Experiencia de la batalla">
        <h3 className="font-semibold text-emerald-200">
          Experiencia ({flags['battle-won'] ? 'ganada' : 'no ganada'})
        </h3>
        {done && <p className="text-xs text-slate-400">Marcado con los datos de la batalla del turno.</p>}
        <table className="w-full text-sm">
          <thead className="text-left text-slate-400">
            <tr>
              <th className="font-normal">Tripulante</th>
              <th className="font-normal">Fue</th>
              <th className="font-normal">Baja</th>
              <th className="font-normal">Huyó (r. 1-2)</th>
              <th className="font-normal">XP</th>
            </tr>
          </thead>
          <tbody>
            {roster.map((c) => {
              const p = part(c)
              const a = award.find((x) => x.c.id === c.id)
              return (
                <tr key={c.id}>
                  <td>{c.name}</td>
                  {(['in', 'casualty', 'fled'] as const).map((k) => (
                    <td key={k}>
                      <input
                        type="checkbox"
                        aria-label={`${c.name}: ${k === 'in' ? 'fue a la batalla' : k === 'casualty' ? 'fue baja' : 'huyó en las rondas 1-2'}`}
                        checked={p[k]}
                        disabled={k !== 'in' && !p.in}
                        onChange={(e) => set(c.id, { [k]: e.target.checked })}
                        className="size-5 accent-emerald-500"
                      />
                    </td>
                  ))}
                  <td title={a?.parts.join(', ')} className="font-mono">
                    {a ? `+${a.xp}` : '—'}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
        <div className="flex flex-wrap gap-3 text-sm">
          {(
            [
              ['Primera baja enemiga', first, setFirst],
              ['Abatió al Unique Individual', unique, setUnique],
            ] as const
          ).map(([label, value, setter]) => (
            <label key={label} className="flex items-center gap-2">
              {label}
              <select
                aria-label={label}
                value={value}
                onChange={(e) => setter(e.target.value)}
                className="field"
              >
                <option value="">—</option>
                {roster
                  .filter((c) => part(c).in)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
              </select>
            </label>
          ))}
        </div>
        <button
          type="button"
          className="btn-primary"
          disabled={awarded}
          onClick={() => {
            const ops: SheetOp[] = award
              .filter((a) => a.xp > 0)
              .map((a) => ({ op: 'adjustCharacter', id: a.c.id, field: 'xp', amount: a.xp }))
            apply(ops, {
              phase: 'post-battle',
              stepId: step.id,
              text: `Experiencia: ${
                award
                  .filter((a) => a.xp > 0)
                  .map((a) => `${a.c.name} +${a.xp}`)
                  .join(', ') || 'nadie gana XP'
              }`,
            })
          }}
        >
          {awarded ? '✓ XP repartida' : 'Repartir XP'}
        </button>
      </section>

      <section className={box} aria-label="Mejoras de personaje">
        <h3 className="font-semibold text-emerald-200">Mejoras (Ability Increase, p.123)</h3>
        {roster.map((c) => {
          const opts = upgradeOptions(c, rows, campaign)
          return (
            <div key={c.id} className="space-y-1">
              <p className="text-sm">
                {c.name}{' '}
                <span className="text-slate-400">
                  ({isBot(c) ? `${campaign.credits} créditos` : `${c.xp} XP`})
                </span>
              </p>
              <div className="flex flex-wrap gap-1.5">
                {opts.map((o) => (
                  <button
                    key={o.stat}
                    type="button"
                    className="btn-secondary min-h-9 px-3 text-sm"
                    disabled={!o.allowed}
                    title={
                      o.reason ?? `${formatStat(o.stat, o.current)} → ${formatStat(o.stat, o.current + 1)}`
                    }
                    onClick={() => apply(upgradeOps(c, o), { phase: 'post-battle', stepId: step.id })}
                  >
                    {STAT_LABELS[o.stat]} +1 ({o.cost} {o.payWith === 'xp' ? 'XP' : 'cr.'})
                  </button>
                ))}
              </div>
            </div>
          )
        })}
      </section>
    </div>
  )
}

const BASIC_WEAPONS = ['Hand gun', 'Blade', 'Colony rifle', 'Shotgun']
const ROLL_TABLES = [
  { id: 'military-weapon', label: 'Military Weapon' },
  { id: 'gear', label: 'Gear' },
  { id: 'gadget', label: 'Gadget' },
]

function PurchasePanel({ campaign, turn, step }: Props) {
  const apply = useApplySheet(campaign.id)
  const setLastTable = useUiStore((s) => s.setLastTable)
  const sold = useStepCount(campaign, turn, step.id, 'Venta')
  const component = useStepCount(campaign, turn, step.id, 'Componente')
  const [pick, setPick] = useState('')
  const comps = getTable('ship-components')?.rows ?? []
  const pay = (cost: number, text: string, extra: SheetOp[] = []) =>
    apply([{ op: 'adjustCounter', counter: 'credits', amount: -cost }, ...extra], {
      phase: 'post-battle',
      stepId: step.id,
      text,
    })
  const sellable = allItems(campaign).filter(({ item }) => !item.damaged)
  return (
    <section className={box} aria-label="Compras y ventas">
      <h3 className="font-semibold text-emerald-200">Compras y ventas · {campaign.credits} créditos</h3>
      <div className="flex flex-wrap gap-2">
        {ROLL_TABLES.map((t) => (
          <button
            key={t.id}
            type="button"
            className="btn-secondary text-sm"
            disabled={campaign.credits < 3}
            onClick={() => {
              pay(3, `Compra: tirada en ${t.label} (−3 créditos)`)
              setLastTable(step.id, t.id)
            }}
          >
            Tirada en {t.label} (3)
          </button>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        {BASIC_WEAPONS.map((w) => (
          <button
            key={w}
            type="button"
            className="btn-secondary text-sm"
            disabled={campaign.credits < 1}
            onClick={() =>
              pay(1, `Compra: ${w} (−1 crédito)`, [
                { op: 'addItem', item: { id: ulid(), name: w, kind: 'weapon', damaged: false } },
              ])
            }
          >
            {w} (1)
          </button>
        ))}
      </div>
      <div className="space-y-1">
        <p className="text-sm text-slate-400">
          Vender objetos sin daños: +1 crédito cada uno, hasta 3 por turno ({sold}/3).
        </p>
        <div className="flex flex-wrap gap-1.5">
          {sellable.map(({ item, ownerId }) => (
            <button
              key={item.id}
              type="button"
              className="chip border-slate-700 text-sm"
              disabled={sold >= 3}
              onClick={() =>
                apply(
                  [
                    { op: 'removeItem', itemId: item.id },
                    { op: 'adjustCounter', counter: 'credits', amount: 1 },
                  ],
                  {
                    phase: 'post-battle',
                    stepId: step.id,
                    text: `Venta: ${item.name}${ownerId ? ` (de ${campaign.crew.find((c) => c.id === ownerId)?.name})` : ''} (+1 crédito)`,
                  },
                )
              }
            >
              Vender {item.name}
            </button>
          ))}
        </div>
      </div>
      {campaign.ship && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <select
            aria-label="Componente de nave"
            value={pick}
            onChange={(e) => setPick(e.target.value)}
            className="field"
          >
            <option value="">Componente de nave (uno por turno)…</option>
            {comps
              .filter((r) => !campaign.ship!.components.includes(r.result))
              .map((r) => (
                <option key={r.result} value={r.result}>
                  {r.result} ({String(r.fields?.cost)})
                </option>
              ))}
          </select>
          <button
            type="button"
            className="btn-secondary text-sm"
            disabled={
              !pick ||
              component > 0 ||
              campaign.credits < Number(comps.find((r) => r.result === pick)?.fields?.cost ?? 0)
            }
            onClick={() => {
              const cost = Number(comps.find((r) => r.result === pick)?.fields?.cost ?? 0)
              pay(cost, `Componente: ${pick} (−${cost} créditos)`, [
                { op: 'updateShip', patch: { components: [...campaign.ship!.components, pick] } },
              ])
              setPick('')
            }}
          >
            Comprar
          </button>
          <span className="text-xs text-slate-400">
            Funciona desde el próximo turno; las piezas de nave descuentan su valor (p.60).
          </span>
        </div>
      )}
    </section>
  )
}

function TrainingPanel({ campaign, turn, step }: Props) {
  const apply = useApplySheet(campaign.id)
  const approved = useAppStore((s) =>
    s.log.find(
      (e) =>
        e.campaignId === campaign.id &&
        e.turn === turn &&
        e.check?.id === 'advanced-training' &&
        e.check.success &&
        !e.undone,
    ),
  )
  const [who, setWho] = useState('')
  const [course, setCourse] = useState('')
  const [xpUsed, setXpUsed] = useState(0)
  if (!approved)
    return (
      <p className="text-sm text-slate-400">Cuando el check de admisión salga bien, aquí se paga el curso.</p>
    )
  const rows = getTable('advanced-training')?.rows ?? []
  const c = campaign.crew.find((x) => x.id === who)
  const opts = c ? courseOptions(c, rows, campaign) : []
  const chosen = opts.find((o) => o.name === course)
  const maxXp = c && chosen && !isBot(c) ? Math.min(c.xp, chosen.cost) : 0
  return (
    <section className={box} aria-label="Pagar el curso">
      <h3 className="font-semibold text-emerald-200">Pagar el curso (XP y créditos)</h3>
      <div className="flex flex-wrap gap-2 text-sm">
        <select
          aria-label="Tripulante del curso"
          value={who}
          onChange={(e) => setWho(e.target.value)}
          className="field"
        >
          <option value="">¿Quién?</option>
          {rosterOf(campaign).map((x) => (
            <option key={x.id} value={x.id}>
              {x.name}
            </option>
          ))}
        </select>
        <select
          aria-label="Curso"
          value={course}
          onChange={(e) => setCourse(e.target.value)}
          className="field"
          disabled={!c}
        >
          <option value="">Curso…</option>
          {opts.map((o) => (
            <option key={o.name} value={o.name} disabled={!o.allowed}>
              {o.name} ({o.cost}){o.reason ? ` · ${o.reason}` : ''}
            </option>
          ))}
        </select>
        {chosen && !isBot(c!) && (
          <label className="flex items-center gap-2">
            XP a usar
            <input
              type="number"
              min={0}
              max={maxXp}
              value={Math.min(xpUsed, maxXp)}
              onChange={(e) => setXpUsed(Math.max(0, Math.min(maxXp, Number(e.target.value) || 0)))}
              className="field w-20"
            />
          </label>
        )}
      </div>
      {chosen && c && (
        <button
          type="button"
          className="btn-primary"
          disabled={!chosen.allowed || chosen.cost - Math.min(xpUsed, maxXp) > campaign.credits}
          onClick={() =>
            apply(courseOps(c, chosen, Math.min(xpUsed, maxXp)), { phase: 'post-battle', stepId: step.id })
          }
        >
          Pagar {chosen.cost - Math.min(xpUsed, maxXp)} créditos
          {Math.min(xpUsed, maxXp) ? ` y ${Math.min(xpUsed, maxXp)} XP` : ''}
        </button>
      )}
    </section>
  )
}

/** Benefits que se cobran al cobrar el trabajo, con su tabla si hay que tirar (pp.83-84). */
const BENEFIT_TABLES: Readonly<Record<string, { tableId: string; label: string }>> = {
  'fringe benefit': { tableId: 'loot', label: 'Loot' },
  'company store': { tableId: 'trade', label: 'Trade' },
}

/**
 * «4. Cobrar» de un trabajo de Patrón: los términos del trabajo a la vista, qué se cobra (Danger
 * Pay, va en la tirada de Get Paid) y el Benefit, que solo se cobra con éxito (p.83).
 */
function PayPanel({ campaign, turn, step, flags }: Props) {
  const apply = useApplySheet(campaign.id)
  const setLastTable = useUiStore((s) => s.setLastTable)
  const rumor = useStepCount(campaign, turn, step.id, 'Connections') > 0
  const job = flags['patron-job'] ? battleJob(campaign, turn) : undefined
  if (!job) return null
  const ok = job.status === 'done' || (job.status === 'accepted' && !!flags['battle-won'])
  const demanding = jobHas(job, 'Demanding')
  const benefit = job.benefits
  const key = benefit?.trim().toLowerCase() ?? ''
  const table = BENEFIT_TABLES[key]
  const detail = benefit ? termDetail('benefits', benefit) : undefined
  return (
    <div className="space-y-3">
      <JobCard job={job} turn={turn} title="Trabajo que se cobra" />
      <section className={box} aria-label="Qué se cobra del trabajo">
        <h3 className="font-semibold text-emerald-200">
          Qué se cobra ({ok ? 'trabajo cumplido' : 'trabajo no cumplido'})
        </h3>
        <ul className="list-disc space-y-1 pl-5 text-sm text-slate-300">
          <li>
            Danger Pay +{job.dangerPay}:{' '}
            {demanding && !ok
              ? 'no se cobra (Demanding: solo con éxito).'
              : 'va sumado en la tirada de Get Paid de abajo.'}
            {job.payRollTwice && ' Paga con 2 dados, el más alto (ya marcado en la tirada).'}
          </li>
          <li>
            {!benefit
              ? 'Sin Benefit.'
              : !ok
                ? `Benefit ${benefit}: no se cobra (solo si el trabajo sale bien).`
                : `Benefit ${benefit}: ${detail ?? ''}`}
          </li>
        </ul>
        {ok && key === 'connections' && (
          <button
            type="button"
            className="btn-secondary text-sm"
            disabled={rumor}
            onClick={() =>
              apply([{ op: 'adjustCounter', counter: 'rumors', amount: 1 }], {
                phase: 'post-battle',
                stepId: step.id,
                text: 'Connections: +1 Rumor',
              })
            }
          >
            {rumor ? '✓ Rumor anotado' : 'Connections: +1 Rumor'}
          </button>
        )}
        {ok && table && (
          <button
            type="button"
            className="btn-secondary text-sm"
            onClick={() => setLastTable(step.id, table.tableId)}
          >
            {benefit}: tirar en {table.label} ↓
          </button>
        )}
        {ok && key === 'health insurance' && (
          <p className="text-sm text-slate-400">Descuéntalo en Hoja → Tripulación (turnos de enfermería).</p>
        )}
      </section>
    </div>
  )
}
