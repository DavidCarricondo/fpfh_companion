/**
 * Registro de batallas de la campaña (#/c/:id/battles): lo que dejó cada batalla (escenario,
 * enemigo, bajas, resultado). La batalla se juega en la pestaña Batalla del turno.
 */
import { Link } from 'react-router'
import { getTable } from '../../content'
import { AI_NAMES, STAR_NAMES, type Battle, type Combatant } from '../../engine/battle'
import { summarize } from '../../engine/battleSummary'
import { useAppStore } from '../../store/campaign'
import type { Campaign } from '../../store/types'
import { Box } from './common'
import { EDGE_LABELS, STATUS_TEXT } from './format'
import { battleStageText, MISSION_LABELS } from './hooks'
import { SummaryList } from './SummaryView'

/** Batallas de la campaña, de la más reciente a la más antigua. */
function useCampaignBattles(campaignId: string): Battle[] {
  const battles = useAppStore((s) => s.battles)
  return Object.values(battles)
    .filter((b) => b.campaignId === campaignId)
    .sort((a, b) => b.turn - a.turn || (a.id < b.id ? 1 : -1))
}

export function BattleRecord({ campaign }: { campaign: Campaign }) {
  const battles = useCampaignBattles(campaign.id)
  const toTurn = `/c/${campaign.id}/turn?tab=battle`
  if (battles.length === 0)
    return (
      <div className="mx-auto w-full max-w-3xl">
        <Box title="Batallas">
          <p className="text-slate-300">Aún no hay batallas. Se juegan en la pestaña Batalla del turno.</p>
          <Link to={toTurn} className="btn-primary">
            Ir a la batalla del turno →
          </Link>
        </Box>
      </div>
    )
  return (
    <div className="mx-auto w-full max-w-3xl space-y-4">
      <Totals battles={battles} />
      <ul className="space-y-2" aria-label="Batallas de la campaña">
        {battles.map((b) => (
          <BattleItem key={b.id} battle={b} current={b.turn === campaign.turn} toTurn={toTurn} />
        ))}
      </ul>
    </div>
  )
}

function Totals({ battles }: { battles: Battle[] }) {
  const done = battles.filter((b) => b.stage === 'done')
  const summaries = done.map((b) => summarize(b))
  const sum = (f: (s: ReturnType<typeof summarize>) => number) => summaries.reduce((n, s) => n + f(s), 0)
  const items: [string, number][] = [
    ['Cerradas', done.length],
    ['Ganadas', summaries.filter((s) => s.result.won).length],
    ['Held the Field', summaries.filter((s) => s.result.heldTheField).length],
    ['Enemigos abatidos', sum((s) => s.enemyCasualties)],
    ['Bajas propias', sum((s) => s.casualties.length)],
  ]
  return (
    <dl className="grid grid-cols-2 gap-2 sm:grid-cols-5" aria-label="Totales">
      {items.map(([k, v]) => (
        <div key={k} className="rounded-lg border border-slate-800 bg-slate-900/40 px-3 py-2">
          <dt className="text-xs text-slate-400">{k}</dt>
          <dd className="text-xl font-semibold">{v}</dd>
        </div>
      ))}
    </dl>
  )
}

function resultText(b: Battle): string {
  if (b.stage !== 'done' || !b.result) return battleStageText(b)
  const won = b.kind === 'rival' || b.kind === 'invasion' ? '' : b.result.won ? 'Ganada' : 'No ganada'
  return [won, b.result.heldTheField ? 'Held the Field' : 'sin mantener el campo'].filter(Boolean).join(' · ')
}

function BattleItem({ battle: b, current, toTurn }: { battle: Battle; current: boolean; toTurn: string }) {
  const title = [`Turno ${b.turn}`, MISSION_LABELS[b.kind], b.enemy?.name].filter(Boolean).join(' · ')
  return (
    <li className="rounded-xl border border-slate-800 bg-slate-900/40">
      <details open={current}>
        <summary className="flex min-h-11 cursor-pointer flex-wrap items-center gap-x-3 px-4 py-2">
          <span className="font-semibold">{title}</span>
          <span className="text-sm text-slate-400">{resultText(b)}</span>
        </summary>
        <div className="space-y-4 px-4 pb-4">
          {current && b.stage !== 'done' && (
            <Link to={toTurn} className="btn-primary">
              Seguir con la batalla en el turno →
            </Link>
          )}
          <Scenario battle={b} />
          {b.enemies.length > 0 && <Figures title="Enemigos" battle={b} list={b.enemies} />}
          {b.crew.length > 0 && <Figures title="Tripulación" battle={b} list={b.crew} />}
          {b.stage === 'done' && <SummaryList battle={b} summary={summarize(b)} />}
        </div>
      </details>
    </li>
  )
}

function Scenario({ battle: b }: { battle: Battle }) {
  const enemyTable = b.enemy ? getTable(b.enemy.tableId)?.name : undefined
  const panic = b.enemy ? (b.enemy.panic[1] === 0 ? '0' : b.enemy.panic.join('-')) : undefined
  const rows: [string, string | undefined][] = [
    ['Deployment Conditions', b.deployment],
    ['Notable Sight', b.notableSight],
    ['Objetivo', b.questFinale ? 'Fight Off (final de Quest)' : b.objective],
    ['Ataque del Rival', b.rivalAttack],
    [
      'Enemigo',
      b.enemy
        ? `${b.enemy.name}${enemyTable ? ` (${enemyTable})` : ''} · IA ${AI_NAMES[b.enemy.ai]} · Panic ${panic}`
        : undefined,
    ],
    ['Reglas del enemigo', b.enemy?.rules],
    ['Borde de entrada', b.edge ? EDGE_LABELS[b.edge] : undefined],
    ['Iniciativa', b.initiative ? (b.initiative.seized ? 'Tomada' : 'No tomada') : undefined],
    ['Battle Events', b.events.length ? b.events.join(' · ') : undefined],
    [
      'Stars of the Story',
      b.starsUsed.length ? b.starsUsed.map((s) => STAR_NAMES[s]).join(' · ') : undefined,
    ],
  ]
  const shown = rows.filter((r): r is [string, string] => !!r[1])
  if (shown.length === 0) return null
  return (
    <section aria-label="Escenario" className="space-y-1">
      <h3 className="text-sm font-semibold tracking-wide text-orange-400 uppercase">Escenario</h3>
      <dl className="grid gap-x-4 gap-y-1 text-sm sm:grid-cols-[auto_1fr]">
        {shown.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-slate-400">{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}

const ROLE_TEXT = {
  specialist: 'Especialista',
  lieutenant: 'Lugarteniente',
  unique: 'Unique Individual',
} as const

function Figures({ title, battle: b, list }: { title: string; battle: Battle; list: Combatant[] }) {
  const nameOf = (id: string) => [...b.crew, ...b.enemies].find((c) => c.id === id)?.name ?? id
  return (
    <section aria-label={title} className="space-y-1">
      <h3 className="text-sm font-semibold tracking-wide text-orange-400 uppercase">{title}</h3>
      <ul className="space-y-0.5 text-sm">
        {list.map((c) => (
          <li key={c.id} className="flex flex-wrap gap-x-2">
            <span className={c.status === 'active' ? '' : 'text-slate-400'}>{c.name}</span>
            {c.role && <span className="text-xs text-amber-200">{ROLE_TEXT[c.role]}</span>}
            {c.profile.weapons.length > 0 && (
              <span className="text-slate-500">{c.profile.weapons.join(', ')}</span>
            )}
            {c.status !== 'active' && (
              <span className="text-slate-300">
                — {STATUS_TEXT[c.status]}
                {c.outRound ? ` (ronda ${c.outRound})` : ''}
                {c.killedBy ? `, por ${nameOf(c.killedBy)}` : ''}
              </span>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}
