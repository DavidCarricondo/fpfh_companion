/**
 * Cierre de la batalla (F3.13–F3.15): resultado, resumen y lo que queda planteado para la
 * post-batalla (heridas, XP, paga, hallazgos, Rivales, invasión).
 */
import { useState } from 'react'
import { Link } from 'react-router'
import { TextDice } from '../../components/TextDice'
import { getTable } from '../../content'
import { END_LABELS, type Battle, type BattleResult } from '../../engine/battle'
import {
  defaultResult,
  injuryTableFor,
  noWinCondition,
  summarize,
  xpInputFor,
  type BattleSummary,
} from '../../engine/battleSummary'
import { battleXp } from '../../engine/checks'
import { useAppStore } from '../../store/campaign'
import type { Campaign } from '../../store/types'
import { BattleJob } from './BattleJob'
import { Box } from './common'
import { useBattleAct } from './hooks'

/** La batalla ha terminado pero aún no se ha cerrado: confirmar el resultado. */
export function CloseView({ campaign, battle }: { campaign: Campaign; battle: Battle }) {
  const act = useBattleAct(battle.id)
  const finishBattle = useAppStore((s) => s.finishBattle)
  const proposed = defaultResult(battle)
  const [result, setResult] = useState<BattleResult>(proposed)
  const summary = summarize(battle, result)
  return (
    <div className="mx-auto w-full max-w-3xl space-y-4">
      <BattleJob campaign={campaign} battle={battle} />
      <Box title="Fin de la batalla">
        <p>{battle.ended ? END_LABELS[battle.ended] : ''}</p>
        <div className="space-y-1">
          {!noWinCondition(battle) ? (
            <label className="flex min-h-11 items-center gap-3">
              <input
                type="checkbox"
                checked={result.won}
                onChange={(e) => setResult({ ...result, won: e.target.checked })}
                className="size-5 accent-emerald-500"
              />
              Ganada (objetivo cumplido
              {battle.objective ? `: ${battle.questFinale ? 'Fight Off' : battle.objective}` : ''})
            </label>
          ) : (
            <p className="text-sm text-slate-400">
              Contra un Rival o en una Invasión no hay condición de victoria.
            </p>
          )}
          <label className="flex min-h-11 items-center gap-3">
            <input
              type="checkbox"
              checked={result.heldTheField}
              onChange={(e) => setResult({ ...result, heldTheField: e.target.checked })}
              className="size-5 accent-emerald-500"
            />
            Held the Field (mantuviste el campo)
          </label>
          {battle.notableSight && battle.notableSight !== 'Nothing special' && (
            <label className="flex min-h-11 items-center gap-3">
              <input
                type="checkbox"
                checked={battle.sightTaken}
                onChange={(e) => act({ type: 'sight', taken: e.target.checked })}
                className="size-5 accent-emerald-500"
              />
              Notable Sight recogido: {battle.notableSight}
            </label>
          )}
        </div>
        {(result.won !== proposed.won || result.heldTheField !== proposed.heldTheField) && (
          <p className="text-xs text-amber-200">Has cambiado el resultado que proponía la app.</p>
        )}
      </Box>
      <SummaryList battle={battle} summary={summary} />
      <div className="flex flex-wrap gap-3">
        <button type="button" className="btn-primary text-lg" onClick={() => finishBattle(battle.id, result)}>
          Cerrar la batalla y pasar a la post-batalla
        </button>
        <button type="button" className="btn-ghost" onClick={() => act({ type: 'reopen' })}>
          Seguir con la batalla
        </button>
      </div>
      <Aftermath campaign={campaign} battle={battle} summary={summary} />
    </div>
  )
}

/** Batalla cerrada: resumen y lo que queda para la post-batalla. */
export function DoneView({ campaign, battle }: { campaign: Campaign; battle: Battle }) {
  const summary = summarize(battle)
  return (
    <div className="mx-auto w-full max-w-3xl space-y-4">
      <SummaryList battle={battle} summary={summary} />
      <Aftermath campaign={campaign} battle={battle} summary={summary} />
      <Link to={`/c/${campaign.id}/turn?tab=post`} className="btn-primary">
        Ir a la post-batalla →
      </Link>
    </div>
  )
}

export function SummaryList({ battle, summary: s }: { battle: Battle; summary: BattleSummary }) {
  const names = (list: { name: string }[]) => list.map((c) => c.name).join(', ') || '—'
  const rows: [string, string][] = [
    [
      'Resultado',
      `${noWinCondition(battle) ? 'Sin condición de victoria' : s.result.won ? 'Ganada' : 'No ganada'} · ${s.result.heldTheField ? 'Held the Field' : 'sin mantener el campo'}`,
    ],
    ['Rondas', String(s.rounds)],
    ['Enemigos', `${s.enemyCasualties} bajas · ${s.enemyBailed} huidos`],
    ['Bajas propias (tiran herida)', names(s.casualties)],
    ['Fuera de combate por aturdimiento (sin tirada)', names(s.knockedOut)],
    ['Primera baja enemiga', s.firstBloodBy?.name ?? '—'],
    [
      'Unique Individual abatido',
      s.uniquesKilled.map((u) => `${u.unique.name}${u.by ? ` (${u.by.name})` : ''}`).join(', ') || '—',
    ],
    ['Notable Sight', s.sight ? `${s.sight.text}${s.sight.taken ? ' (recogido)' : ' (sin recoger)'}` : '—'],
    ['Huyeron en las rondas 1-2 (sin XP)', names(s.fledEarly)],
  ]
  return (
    <Box title="Resumen">
      <dl className="grid gap-x-4 gap-y-1 text-sm sm:grid-cols-[auto_1fr]">
        {rows.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-slate-400">{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
    </Box>
  )
}

/** Post-batalla planteada (F3.14): heridas por personaje, XP y pasos que dependen del resultado. */
export function Aftermath({
  campaign,
  battle,
  summary: s,
}: {
  campaign: Campaign
  battle: Battle
  summary: BattleSummary
}) {
  const character = (id: string) => campaign.crew.find((c) => c.id === id)
  const xp = battle.crew.flatMap((b) => {
    const c = character(b.id)
    const input = xpInputFor(battle, s, b.id, { easy: campaign.settings.difficulty === 'easy' })
    return c && input ? [{ c, ...battleXp(c, input) }] : []
  })
  const sight =
    s.sight && s.sight.taken
      ? getTable('notable-sights')?.rows.find((r) => r.result === s.sight!.text)
      : undefined
  return (
    <Box title="Para la post-batalla">
      <div className="space-y-3 text-sm">
        <div>
          <h3 className="font-medium">Heridas</h3>
          {s.casualties.length === 0 ? (
            <p className="text-slate-400">Nadie tiene que tirar en la tabla de heridas.</p>
          ) : (
            <ul className="list-disc pl-5">
              {s.casualties.map((b) => {
                const c = character(b.id)
                const t = getTable(c ? injuryTableFor(c) : 'injury')
                return (
                  <li key={b.id}>
                    {b.name}: {t?.name}
                    {c && c.stats.luck > 0 ? ' (con Luck: si fuera a morir, sobrevive y la pierde toda)' : ''}
                  </li>
                )
              })}
            </ul>
          )}
        </div>
        <div>
          <h3 className="font-medium">Experiencia (p.123)</h3>
          <ul className="space-y-0.5">
            {xp.map(({ c, xp: n, parts }) => (
              <li key={c.id}>
                {c.name}: <strong>+{n} XP</strong>{' '}
                <span className="text-slate-400">({parts.join(', ')})</span>
              </li>
            ))}
          </ul>
        </div>
        <ul className="list-disc space-y-0.5 pl-5">
          <li>
            Paga:{' '}
            {battle.kind === 'invasion'
              ? 'ninguna (Invasion)'
              : `1D6 créditos${s.result.won && battle.kind !== 'rival' ? '; al haber ganado, un 1 o un 2 cuentan como 3' : ''}${battle.kind === 'patron' ? ' + Danger Pay' : ''}`}
            .
          </li>
          {s.result.heldTheField && battle.kind !== 'invasion' && (
            <li>Battlefield Finds: tienes una tirada (mantuviste el campo).</li>
          )}
          {battle.enemy?.invasionThreat && (
            <li>El enemigo era Invasion Threat: toca comprobar la invasión.</li>
          )}
          {battle.kind !== 'invasion' && battle.enemy?.tableId !== 'roving-threats' && (
            <li>
              Rivales:{' '}
              {battle.kind === 'rival'
                ? 'tirada para quitarte al Rival de encima'
                : 'con Held the Field, tirada para ver si se convierten en Rivales'}
              .
            </li>
          )}
          {sight?.detail && (
            <li>
              Notable Sight ({sight.result}): {sight.detail}
              <TextDice text={sight.detail} />
            </li>
          )}
        </ul>
        <p className="text-xs text-slate-400">
          Al cerrar, la batalla rellena las respuestas de la post-batalla (ganada, Held the Field, Unique
          abatido, tipo de misión, Invasion Threat) y la XP sale ya marcada en su paso.
        </p>
      </div>
    </Box>
  )
}
