/**
 * Fase final de la ronda (F3.10–F3.12): moral del enemigo, recordatorios por condición, Battle
 * Events, objetivo, Notable Sight y retirada del enemigo.
 */
import { useState } from 'react'
import { TextDice } from '../../components/TextDice'
import type { Battle } from '../../engine/battle'
import {
  bailCount,
  briefEngagementEnds,
  delayedArrives,
  endOfRoundReminders,
  enemyWithdraws,
  moraleCheck,
  moraleEligible,
  type Reminder,
} from '../../engine/morale'
import { noWinCondition } from '../../engine/battleSummary'
import { useAppStore } from '../../store/campaign'
import type { Campaign } from '../../store/types'
import { TablePanel } from '../tables/TablePanel'
import { Box, D6Pool } from './common'
import { stepById, useBattleAct, usePool } from './hooks'

interface Props {
  campaign: Campaign
  battle: Battle
}

export function EndPhasePanel({ campaign, battle }: Props) {
  const reminders = endOfRoundReminders(battle, { battleEvents: campaign.settings.battleEvents })
  return (
    <div className="space-y-4">
      <MoralePanel battle={battle} />
      {reminders.map((r) => (
        <ReminderBox key={r.id} campaign={campaign} battle={battle} reminder={r} />
      ))}
      <ObjectiveBox battle={battle} />
    </div>
  )
}

/** ¿Ya se aplicó la moral en esta ronda? (hay una entrada viva en el diario). */
function useMoraleDone(battle: Battle): boolean {
  return useAppStore((s) =>
    s.log.some(
      (e) =>
        e.battleId === battle.id &&
        e.round === battle.round &&
        !e.undone &&
        e.text.startsWith(`Moral (ronda ${battle.round})`),
    ),
  )
}

/** Moral (F3.10): dados = bajas enemigas de la ronda; cada dado en el rango de Panic hace huir a una. */
function MoralePanel({ battle }: { battle: Battle }) {
  const act = useBattleAct(battle.id)
  const done = useMoraleDone(battle)
  const check = moraleCheck(battle)
  const [dice, setDice] = usePool(`${battle.id}:${battle.round}:morale`)
  const [bail, setBail] = useState<string[]>([])
  const eligible = moraleEligible(battle)
  const fleeing = Math.min(bailCount(dice, check.panic), eligible.length)
  const rolled = dice.length >= check.dice
  const panicText = check.panic
    ? check.panic[0] === check.panic[1]
      ? `${check.panic[0]}`
      : `${check.panic[0]}-${check.panic[1]}`
    : '—'
  return (
    <Box title="Moral del enemigo" aside={<span className="text-xs text-slate-500">p.114</span>}>
      <p className="text-sm">
        Bajas enemigas por combate esta ronda: <strong>{battle.casualtiesThisRound}</strong> · Dados de moral:{' '}
        <strong>{check.dice}</strong> · Rango de Panic: <strong>{panicText}</strong>
      </p>
      {check.notes.length > 0 && <p className="text-xs text-slate-400">{check.notes.join(' · ')}</p>}
      {done ? (
        <p className="text-sm text-emerald-300">✓ Moral resuelta en esta ronda.</p>
      ) : check.dice === 0 ? (
        <button
          type="button"
          className="btn-secondary"
          onClick={() => act({ type: 'morale', dice: [], bail: [] })}
        >
          Sin chequeo de moral: anotar
        </button>
      ) : (
        <>
          <D6Pool label="Dados de moral" value={dice} onChange={setDice} count={check.dice} />
          {rolled && (
            <div className="space-y-2">
              <p className="text-sm">
                {fleeing === 0 ? (
                  'Ningún dado cae en el rango de Panic: nadie huye.'
                ) : (
                  <>
                    Huyen <strong>{fleeing}</strong>. Elige las figuras más cercanas a <em>su</em> borde (los
                    Fearless no cuentan):
                  </>
                )}
              </p>
              {fleeing > 0 && (
                <div className="flex flex-wrap gap-2">
                  {eligible.map((e) => {
                    const on = bail.includes(e.id)
                    return (
                      <button
                        key={e.id}
                        type="button"
                        aria-pressed={on}
                        disabled={!on && bail.length >= fleeing}
                        onClick={() => setBail(on ? bail.filter((x) => x !== e.id) : [...bail, e.id])}
                        className={`chip ${on ? 'border-rose-500 bg-rose-900/50' : 'border-slate-700'}`}
                      >
                        {e.name}
                      </button>
                    )
                  })}
                </div>
              )}
              <button
                type="button"
                className="btn-primary"
                disabled={bail.length !== fleeing}
                onClick={() => {
                  if (act({ type: 'morale', dice, bail })) setBail([])
                }}
              >
                Aplicar la moral
              </button>
            </div>
          )}
        </>
      )}
    </Box>
  )
}

function ReminderBox({ campaign, battle, reminder }: Props & { reminder: Reminder }) {
  const act = useBattleAct(battle.id)
  const [dice, setDice] = usePool(`${battle.id}:${battle.round}:${reminder.id}`)
  const need = typeof reminder.dice === 'object' ? reminder.dice.dice : 1
  const rolled = dice.length >= need
  const sum = dice.reduce((a, b) => a + b, 0)
  const eventStep = stepById('battle.round.events')
  const already = battle.events.length >= (battle.round >= 4 ? 2 : 1)
  return (
    <Box title="Recordatorio" aside={<span className="text-xs text-slate-500">p.{reminder.page}</span>}>
      <p className="text-sm">{reminder.text}</p>
      {reminder.id === 'battle-event' &&
        (already ? (
          <>
            <p className="text-sm text-emerald-300">✓ {battle.events.at(-1)}</p>
            <TextDice text={battle.events.at(-1) ?? ''} />
          </>
        ) : (
          <div className="rounded-lg border border-slate-800 p-3">
            <TablePanel
              tableId="battle-events"
              context={{
                campaignId: campaign.id,
                turn: battle.turn,
                phase: 'battle',
                ...(eventStep ? { step: eventStep } : {}),
              }}
              onConfirmed={(r) =>
                act({ type: 'event', text: `${r.row.result}${r.row.detail ? `: ${r.row.detail}` : ''}` })
              }
            />
          </div>
        ))}
      {reminder.dice && reminder.id !== 'visibility' && (
        <>
          <D6Pool label="Tirada" value={dice} onChange={setDice} count={need} />
          {rolled &&
            reminder.id === 'brief-engagement' &&
            (briefEngagementEnds(sum, battle.round) ? (
              <button
                type="button"
                className="btn-primary"
                onClick={() => act({ type: 'end', reason: 'brief-engagement' })}
              >
                {sum} ≤ {battle.round}: la batalla termina sin resolverse
              </button>
            ) : (
              <p className="text-sm">
                {sum} &gt; {battle.round}: la batalla continúa.
              </p>
            ))}
          {rolled &&
            reminder.id === 'delayed' &&
            (delayedArrives(sum, battle.round) ? (
              <div className="flex flex-wrap gap-2">
                <span className="text-sm">Llegan:</span>
                {battle.crew
                  .filter((c) => c.waiting && c.status === 'active')
                  .map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      className="btn-secondary"
                      onClick={() => act({ type: 'arrive', id: c.id })}
                    >
                      {c.name} entra
                    </button>
                  ))}
              </div>
            ) : (
              <p className="text-sm">Aún no llegan.</p>
            ))}
          {rolled &&
            reminder.id === 'withdrawal' &&
            (enemyWithdraws(dice) ? (
              <button
                type="button"
                className="btn-primary"
                onClick={() => act({ type: 'end', reason: 'enemy-withdrew' })}
              >
                Un 1 natural: el enemigo se retira (mantienes el campo)
              </button>
            ) : (
              <p className="text-sm">Sin un 1: el enemigo sigue luchando.</p>
            ))}
        </>
      )}
    </Box>
  )
}

function ObjectiveBox({ battle }: { battle: Battle }) {
  const act = useBattleAct(battle.id)
  const sight =
    battle.notableSight && battle.notableSight !== 'Nothing special' ? battle.notableSight : undefined
  const objective = battle.questFinale ? 'Fight Off' : battle.objective
  if (noWinCondition(battle) && !sight) return null
  return (
    <Box title="Objetivo y Notable Sight">
      {!noWinCondition(battle) && objective && (
        <label className="flex min-h-11 items-center gap-3 text-sm">
          <input
            type="checkbox"
            checked={battle.objectiveDone}
            onChange={(e) => act({ type: 'objective', done: e.target.checked })}
            className="size-5 accent-emerald-500"
          />
          Objetivo cumplido: {objective}
          {(objective === 'Fight Off' || objective === 'Defend') && (
            <span className="text-xs text-slate-400">(se gana manteniendo el campo)</span>
          )}
        </label>
      )}
      {sight && (
        <label className="flex min-h-11 items-center gap-3 text-sm">
          <input
            type="checkbox"
            checked={battle.sightTaken}
            onChange={(e) => act({ type: 'sight', taken: e.target.checked })}
            className="size-5 accent-emerald-500"
          />
          Notable Sight recogido: {sight}
        </label>
      )}
    </Box>
  )
}
