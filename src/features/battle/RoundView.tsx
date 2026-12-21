/**
 * Rondas de batalla (M10, F3.6–F3.8): barra de fase con un botón grande, Reacción con asignación
 * de dados, listas de activación por fase y marcadores por figura.
 */
import { useState } from 'react'
import { TextDice } from '../../components/TextDice'
import {
  actorsOf,
  automaticEnd,
  END_LABELS,
  feralWarning,
  nextPhase,
  onTable,
  pendingIn,
  phaseName,
  PHASES,
  type Battle,
  type BattlePhase,
  type Combatant,
} from '../../engine/battle'
import { hasItem } from '../../engine/checks'
import { startOfRoundReminders } from '../../engine/morale'
import { ulid } from '../../lib/ulid'
import type { Campaign } from '../../store/types'
import { Box, D6Pool, UndoLast } from './common'
import { useBattleAct, usePool } from './hooks'
import { AiCard } from './DeploymentGuide'
import { BattleJob } from './BattleJob'
import { carriedItems, profileLine, STATUS_TEXT } from './format'
import { EndPhasePanel } from './EndPhasePanel'
import { Loadout } from './Loadout'
import type { Item } from '../../engine/campaign'
import { HitCalculator } from './HitCalculator'
import { StarsOfStory } from './StarsOfStory'

interface Props {
  campaign: Campaign
  battle: Battle
}

export function RoundView({ campaign, battle }: Props) {
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="min-w-0 space-y-4">
        <RoundBar battle={battle} />
        <EndBanner battle={battle} />
        {battle.phase === 'initiative' && <InitiativePhase battle={battle} />}
        {battle.phase === 'reaction' && <ReactionAssign campaign={campaign} battle={battle} />}
        {(battle.phase === 'quick' || battle.phase === 'enemy' || battle.phase === 'slow') && (
          <PhaseList battle={battle} />
        )}
        {battle.phase === 'end' && <EndPhasePanel campaign={campaign} battle={battle} />}
        <Roster campaign={campaign} battle={battle} />
      </div>
      <aside className="space-y-4">
        <ScenarioCard battle={battle} />
        <BattleJob campaign={campaign} battle={battle} />
        <StarsOfStory campaign={campaign} battle={battle} />
        <HitCalculator battle={battle} />
      </aside>
    </div>
  )
}

/** Ronda y fase, con el botón grande para avanzar (spec §10). */
function RoundBar({ battle }: { battle: Battle }) {
  const act = useBattleAct(battle.id)
  const pending =
    battle.phase === 'quick' || battle.phase === 'enemy' || battle.phase === 'slow'
      ? pendingIn(battle, battle.phase)
      : []
  const next =
    battle.phase === 'end' ? `Ronda ${battle.round + 1} →` : `${phaseName(nextPhase(battle.phase))} →`
  // La fase de Iniciativa solo aparece antes de la ronda 1, si se tomó (p.112).
  const phases: readonly BattlePhase[] =
    battle.round === 1 && battle.initiative?.seized ? ['initiative', ...PHASES] : PHASES
  const advance = () => {
    if (
      pending.length &&
      !window.confirm(`Aún no han actuado: ${pending.map((c) => c.name).join(', ')}. ¿Pasar de fase?`)
    )
      return
    act({ type: 'nextPhase' })
  }
  return (
    <section
      aria-label="Ronda"
      className="sticky top-0 z-10 flex flex-wrap items-center gap-3 rounded-xl border border-sky-900 bg-slate-950/95 p-3"
    >
      <div>
        <p className="text-2xl font-semibold">
          {battle.phase === 'initiative' ? 'Antes de la ronda 1' : `Ronda ${battle.round}`}
        </p>
        <ol className="flex flex-wrap gap-1 text-xs" aria-label="Fases">
          {phases.map((p) => (
            <li
              key={p}
              aria-current={p === battle.phase ? 'step' : undefined}
              className={`rounded px-2 py-0.5 ${p === battle.phase ? 'bg-sky-700 text-white' : 'text-slate-400'}`}
            >
              {phaseName(p)}
            </li>
          ))}
        </ol>
      </div>
      <div className="ml-auto flex flex-wrap items-center gap-2">
        <UndoLast battleId={battle.id} />
        <button type="button" className="btn-primary min-h-14 px-6 text-lg" onClick={advance}>
          {next}
        </button>
      </div>
      {startOfRoundReminders(battle).length > 0 && battle.phase === 'reaction' && (
        <ul className="w-full space-y-1 text-sm text-amber-200">
          {startOfRoundReminders(battle).map((r) => (
            <li key={r.id}>
              ⚑ {r.text} <span className="text-slate-500">p.{r.page}</span>
              <TextDice key={battle.round} text={r.text} />
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

/** Comprobación de final (F3.12): todos los enemigos fuera o toda la tripulación fuera. */
function EndBanner({ battle }: { battle: Battle }) {
  const act = useBattleAct(battle.id)
  const reason = automaticEnd(battle)
  const [manual, setManual] = useState(false)
  return (
    <div className="flex flex-wrap items-center gap-2">
      {reason && (
        <div className="flex w-full flex-wrap items-center gap-3 rounded-xl border border-emerald-800 bg-emerald-950/30 p-3">
          <p className="font-medium">{END_LABELS[reason]}: la batalla ha terminado.</p>
          <button type="button" className="btn-primary" onClick={() => act({ type: 'end', reason })}>
            Terminar la batalla
          </button>
        </div>
      )}
      {!reason && (
        <button type="button" className="btn-ghost text-sm" onClick={() => setManual((v) => !v)}>
          Terminar la batalla antes…
        </button>
      )}
      {manual && !reason && (
        <>
          <button
            type="button"
            className="btn-secondary text-sm"
            onClick={() => act({ type: 'end', reason: 'crew-left' })}
          >
            La tripulación abandona el campo
          </button>
          <button
            type="button"
            className="btn-secondary text-sm"
            onClick={() => act({ type: 'end', reason: 'manual' })}
          >
            Terminar por otro motivo
          </button>
        </>
      )}
    </div>
  )
}

/**
 * Iniciativa tomada (p.112): antes de la ronda 1 cada tripulante puede mover o disparar; los
 * disparos solo impactan con un 6 natural. Marcar a quién lo hizo es opcional.
 */
function InitiativePhase({ battle }: { battle: Battle }) {
  const act = useBattleAct(battle.id)
  const acted = battle.initiative?.acted ?? []
  return (
    <Box title="Iniciativa" aside={<span className="text-xs text-slate-500">p.112</span>}>
      <p className="text-sm text-slate-300">
        Habéis tomado la iniciativa: antes de la ronda 1, cada tripulante puede mover o disparar. Los disparos
        solo impactan con un 6 natural. Marca quién lo hizo:
      </p>
      <ul className="space-y-1">
        {onTable(battle.crew).map((c) => {
          const on = acted.includes(c.id)
          return (
            <li key={c.id} className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                aria-pressed={on}
                onClick={() => act({ type: 'initiativeActed', id: c.id, acted: !on })}
                className={`btn min-w-48 justify-start border ${on ? 'border-emerald-600 bg-emerald-900/40' : 'border-sky-700 bg-sky-950/40'}`}
              >
                {on ? '✓ ' : ''}
                {c.name}
              </button>
              <span className="text-xs text-slate-400">{c.profile.weapons.join(', ')}</span>
            </li>
          )
        })}
      </ul>
    </Box>
  )
}

/** Reacción (F3.6): introducir los dados y asignarlos tocando dado → personaje. */
function ReactionAssign({ campaign, battle }: Props) {
  const act = useBattleAct(battle.id)
  const crew = onTable(battle.crew)
  const extra = hasItem(campaign, 'Communicator') ? 1 : 0
  const [pool, setPool] = usePool(`${battle.id}:${battle.round}`)
  const [selected, setSelected] = useState<number>()
  // Dados libres: los del montón menos los ya asignados.
  const free = [...pool]
  for (const c of crew) {
    const i = c.reactionDie !== undefined ? free.indexOf(c.reactionDie) : -1
    if (i >= 0) free.splice(i, 1)
  }
  const warning = feralWarning(battle.crew)
  const caughtOffGuard = battle.round === 1 && battle.deployment === 'Caught off guard'
  return (
    <Box title="Reacción" aside={<span className="text-xs text-slate-500">p.112</span>}>
      <p className="text-sm text-slate-300">
        Tira {crew.length} D6{extra ? ' (+1 por el Communicator: luego descarta uno)' : ''}. Toca un dado y
        luego al tripulante: con un resultado igual o menor que su Reactions actúa en Acciones rápidas; si no,
        en las lentas.
      </p>
      {caughtOffGuard && (
        <p className="text-sm text-amber-200">
          Caught off guard: en esta ronda todos actúan en Acciones lentas.
        </p>
      )}
      <D6Pool label="Dados de Reacción" value={pool} onChange={setPool} count={crew.length + extra} />
      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Dados sin asignar">
        {free.map((d, i) => (
          <button
            key={`${d}-${i}`}
            type="button"
            role="radio"
            aria-checked={selected === i}
            aria-label={`Dado ${d}`}
            onClick={() => setSelected(selected === i ? undefined : i)}
            className={`key h-14 w-14 ${selected === i ? 'border-sky-400 bg-sky-800' : ''}`}
          >
            {d}
          </button>
        ))}
        {pool.length > 0 && free.length === 0 && (
          <span className="text-sm text-slate-400">Todos los dados asignados.</span>
        )}
      </div>
      <ul className="space-y-1">
        {crew.map((c) => (
          <li key={c.id} className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              className="btn-secondary min-w-40 justify-start"
              disabled={selected === undefined}
              onClick={() => {
                if (selected === undefined) return
                if (act({ type: 'reaction', id: c.id, die: free[selected]! })) setSelected(undefined)
              }}
            >
              {c.name} <span className="text-slate-400">· Reactions {c.profile.reactions ?? 1}</span>
              {c.feral && <span className="text-xs text-amber-300">Feral</span>}
            </button>
            {c.reactionDie !== undefined && (
              <button
                type="button"
                className="btn-ghost min-h-9 font-mono"
                aria-label={`Quitar el dado de ${c.name}`}
                onClick={() => act({ type: 'reaction', id: c.id, die: null })}
              >
                [{c.reactionDie}] ✕
              </button>
            )}
            <ActsToggle battle={battle} c={c} />
          </li>
        ))}
      </ul>
      {warning && <p className="text-sm text-amber-200">⚠ {warning}</p>}
    </Box>
  )
}

function ActsToggle({ battle, c }: { battle: Battle; c: Combatant }) {
  const act = useBattleAct(battle.id)
  return (
    <span className="inline-flex gap-1" role="radiogroup" aria-label={`Fase de ${c.name}`}>
      {(['quick', 'slow'] as const).map((a) => (
        <button
          key={a}
          type="button"
          role="radio"
          aria-checked={c.acts === a}
          onClick={() => act({ type: 'setActs', id: c.id, acts: a })}
          className={`chip min-h-9 ${c.acts === a ? (a === 'quick' ? 'border-emerald-500 bg-emerald-900/50' : 'border-amber-500 bg-amber-900/40') : 'border-slate-700 text-slate-400'}`}
        >
          {a === 'quick' ? 'Rápida' : 'Lenta'}
        </button>
      ))}
    </span>
  )
}

/** Fases Rápidas, Enemigo y Lentas (F3.7): quién actúa y quién falta. */
function PhaseList({ battle }: { battle: Battle }) {
  const act = useBattleAct(battle.id)
  const phase = battle.phase
  const actors = actorsOf(battle, phase)
  const surprise = phase === 'enemy' && battle.round === 1 && battle.deployment === 'Surprise encounter'
  return (
    <Box title={phaseName(phase)} aside={<span className="text-xs text-slate-500">p.112-113</span>}>
      {phase === 'enemy' && (
        <p className="text-sm text-slate-300">
          Orden sugerido: de la figura más cercana a tu borde a la más lejana; a igual distancia, empieza por
          su izquierda.
        </p>
      )}
      {surprise && (
        <p className="text-sm text-amber-200">
          Surprise encounter: el enemigo no puede actuar en la ronda 1.
        </p>
      )}
      {actors.length === 0 && <p className="text-sm text-slate-400">Nadie actúa en esta fase.</p>}
      <ul className="space-y-1">
        {actors.map((c) => (
          <li key={c.id} className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              aria-pressed={c.activated}
              disabled={c.activated}
              onClick={() => act({ type: 'activate', id: c.id })}
              className={`btn min-w-48 justify-start border ${c.activated ? 'border-slate-800 text-slate-500 line-through' : 'border-sky-700 bg-sky-950/40'}`}
            >
              {c.activated ? '✓ ' : ''}
              {c.name}
              {c.stuns > 0 && !c.activated && (
                <span className="text-xs text-amber-300"> aturdido ×{c.stuns}: mueve O actúa</span>
              )}
            </button>
            <span className="text-xs text-slate-400">{c.profile.weapons.join(', ')}</span>
          </li>
        ))}
      </ul>
      {phase === 'enemy' && battle.enemy && <AiCard ai={battle.enemy.ai} />}
    </Box>
  )
}

/** Marcadores por figura (F3.8): aturdimientos, baja, huida y fuera de mesa. */
function Roster({ campaign, battle }: Props) {
  return (
    <div className="grid gap-4 xl:grid-cols-2">
      <Box title="Tripulación">
        <ul className="space-y-2">
          {battle.crew.map((c) => (
            <FigureRow
              key={c.id}
              battle={battle}
              c={c}
              items={carriedItems(campaign.crew.find((x) => x.id === c.refId)?.equipment ?? [])}
            />
          ))}
        </ul>
      </Box>
      <Box title="Enemigos" aside={<Reinforce battle={battle} />}>
        <ul className="space-y-2">
          {battle.enemies.map((c) => (
            <FigureRow key={c.id} battle={battle} c={c} />
          ))}
        </ul>
      </Box>
    </div>
  )
}

function FigureRow({ battle, c, items }: { battle: Battle; c: Combatant; items?: readonly Item[] }) {
  const act = useBattleAct(battle.id)
  const [killing, setKilling] = useState(false)
  const out = c.status !== 'active'
  const shooters = onTable(battle.crew)
  return (
    <li
      className={`space-y-1 rounded-lg border p-2 text-sm ${out ? 'border-slate-900 text-slate-500' : 'border-slate-800'}`}
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium">{c.name}</span>
        {c.role && (
          <span className="text-xs text-amber-300">
            {c.role === 'lieutenant' ? 'Lugarteniente' : c.role === 'specialist' ? 'Especialista' : 'Unique'}
          </span>
        )}
        {c.waiting && <span className="text-xs text-amber-200">retrasado</span>}
        {out && (
          <span>
            {STATUS_TEXT[c.status]} (r. {c.outRound})
          </span>
        )}
        {!out && c.stuns > 0 && (
          <span
            className="rounded bg-amber-900/60 px-2 text-xs text-amber-100"
            aria-label={`${c.stuns} aturdimientos`}
          >
            {'✶'.repeat(c.stuns)}
          </span>
        )}
        {!out && c.activated && <span className="text-xs text-slate-500">ya actuó</span>}
      </div>
      {!out && (
        <div className="space-y-1 text-xs">
          <p className="text-slate-400">{profileLine(c)}</p>
          <Loadout weapons={c.profile.weapons} {...(items ? { items } : {})} rules={c.rules} />
        </div>
      )}
      <div className="flex flex-wrap gap-1">
        {out ? (
          <button
            type="button"
            className="btn-ghost min-h-9 text-xs"
            onClick={() => act({ type: 'restore', id: c.id })}
          >
            Corregir: vuelve a la mesa
          </button>
        ) : c.waiting ? (
          <button
            type="button"
            className="btn-secondary min-h-9 text-xs"
            onClick={() => act({ type: 'arrive', id: c.id })}
          >
            Entra por tu borde
          </button>
        ) : (
          <>
            <button
              type="button"
              className="btn-secondary min-h-9 text-xs"
              onClick={() => act({ type: 'stun', id: c.id, amount: 1 })}
            >
              + Aturdido
            </button>
            {c.stuns > 0 && (
              <button
                type="button"
                className="btn-ghost min-h-9 text-xs"
                onClick={() => act({ type: 'stun', id: c.id, amount: -1 })}
              >
                − Aturdido
              </button>
            )}
            <button
              type="button"
              className="btn-secondary min-h-9 text-xs"
              onClick={() =>
                c.side === 'enemy' && shooters.length
                  ? setKilling((v) => !v)
                  : act({ type: 'casualty', id: c.id })
              }
            >
              Baja
            </button>
            {c.side === 'crew' && (
              <button
                type="button"
                className="btn-ghost min-h-9 text-xs"
                onClick={() => act({ type: 'leaveTable', id: c.id })}
              >
                Sale del campo
              </button>
            )}
          </>
        )}
      </div>
      {killing && !out && (
        <div
          className="flex flex-wrap items-center gap-1"
          role="group"
          aria-label={`Quién abatió a ${c.name}`}
        >
          <span className="text-xs text-slate-400">¿Quién?</span>
          {shooters.map((s) => (
            <button
              key={s.id}
              type="button"
              className="chip min-h-9 border-slate-600 text-xs"
              onClick={() => {
                act({ type: 'casualty', id: c.id, by: s.id })
                setKilling(false)
              }}
            >
              {s.name}
            </button>
          ))}
          <button
            type="button"
            className="chip min-h-9 border-slate-700 text-xs text-slate-400"
            onClick={() => {
              act({ type: 'casualty', id: c.id })
              setKilling(false)
            }}
          >
            Otro / no importa
          </button>
        </div>
      )}
    </li>
  )
}

/** Refuerzos enemigos (Battle Events): copia el perfil de una figura básica. */
function Reinforce({ battle }: { battle: Battle }) {
  const act = useBattleAct(battle.id)
  const base = battle.enemies.find((e) => !e.role) ?? battle.enemies[0]
  if (!base) return null
  return (
    <button
      type="button"
      className="btn-ghost min-h-9 text-xs"
      onClick={() =>
        act({
          type: 'addEnemies',
          reason: 'Refuerzos',
          enemies: [
            {
              ...base,
              id: ulid(),
              name: `${battle.enemy?.name ?? 'Enemigo'} ${battle.enemies.length + 1}`,
              stuns: 0,
              status: 'active',
              activated: false,
            },
          ],
        })
      }
    >
      + Refuerzo
    </button>
  )
}

function ScenarioCard({ battle }: { battle: Battle }) {
  const rows = [
    ['Enemigo', battle.enemy?.name],
    ['Condición', battle.deployment],
    ['Objetivo', battle.questFinale ? 'Fight Off (final de Quest)' : battle.objective],
    ['Notable Sight', battle.notableSight],
    ['Battle Events', battle.events.join(' · ')],
  ].filter(([, v]) => v)
  return (
    <Box title="Escenario">
      <dl className="space-y-1 text-sm">
        {rows.map(([k, v]) => (
          <div key={k}>
            <dt className="text-slate-400">{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
    </Box>
  )
}
