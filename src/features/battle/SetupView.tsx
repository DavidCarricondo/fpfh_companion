/**
 * Preparación de la batalla (M9, F3.1–F3.5): misión → Deployment Conditions → Notable Sights →
 * Objective → enemigo → número → armas → Unique Individual → fuerza enemiga → despliegue →
 * tripulación → iniciativa. Cada tirada se hace con los paneles de siempre y queda en el diario.
 */
import { useState } from 'react'
import { TextDice } from '../../components/TextDice'
import { getTable } from '../../content'
import {
  MISSION_KINDS,
  type Battle,
  type EnemyType,
  type ForcePlan,
  type MissionKind,
  type ScenarioPatch,
} from '../../engine/battle'
import {
  buildForce,
  crewCombatant,
  crewWarnings,
  eligibleCrew,
  enemyCount,
  enemyTypeFromRow,
  fixedWeapon,
  parseWeaponCode,
  scenarioNumbersMod,
  specialistCount,
  specialistTableId,
  uniqueFromRow,
  weaponTableId,
} from '../../engine/battleSetup'
import { rosterOf, type Rival } from '../../engine/campaign'
import type { TableDef } from '../../engine/types'
import { ulid } from '../../lib/ulid'
import { useAppStore } from '../../store/campaign'
import type { Campaign } from '../../store/types'
import { CheckPanel } from '../checks/CheckPanel'
import { useTurnFlags } from '../checklist/useTurnFlags'
import { TablePanel, type ConfirmedRoll, type TableContext } from '../tables/TablePanel'
import { BattleJob } from './BattleJob'
import { Box } from './common'
import { encounterColumn, MISSION_LABELS, scenarioColumn, stepById, useBattleAct } from './hooks'
import { DeploymentGuide } from './DeploymentGuide'
import { EnemyCard } from './EnemyCard'

const ENEMY_TABLES = ['criminal-elements', 'hired-muscle', 'interested-parties', 'roving-threats'] as const

const OBJECTIVE_TABLES: Partial<Record<MissionKind, string>> = {
  opportunity: 'opportunity-objectives',
  patron: 'patron-objectives',
  quest: 'quest-objectives',
}

interface Props {
  campaign: Campaign
  battle: Battle
}

export function SetupView({ campaign, battle }: Props) {
  const act = useBattleAct(battle.id)
  const discard = useAppStore((s) => s.discardBattle)
  const scenario = (patch: ScenarioPatch, text?: string) =>
    act({ type: 'scenario', patch, ...(text ? { text } : {}) })
  const plan = (p: Partial<ForcePlan>, text?: string) =>
    scenario({ forcePlan: { ...battle.forcePlan, ...p } }, text)
  const context = (stepId: string): TableContext => {
    const step = stepById(stepId)
    return { campaignId: campaign.id, turn: battle.turn, phase: 'battle-setup', ...(step ? { step } : {}) }
  }
  const invasion = battle.kind === 'invasion'

  return (
    <div className="mx-auto w-full max-w-4xl space-y-4">
      <MissionBox campaign={campaign} battle={battle} scenario={scenario} context={context} />
      <BattleJob campaign={campaign} battle={battle} />

      {!invasion && (
        <Box title="2. Escenario">
          <Picked label="Deployment Conditions" tableId="deployment-conditions" value={battle.deployment} />
          <RollSlot
            key={`dep:${battle.kind}`}
            done={!!battle.deployment}
            tableId="deployment-conditions"
            context={context('battle.setup.deployment')}
            column={scenarioColumn(battle.kind)}
            onPick={(r) => scenario({ deployment: r.row.result }, `Deployment Conditions: ${r.row.result}`)}
          />
          <Picked label="Notable Sights" tableId="notable-sights" value={battle.notableSight} />
          {battle.notableSight && battle.notableSight !== 'Nothing special' && (
            <div className="space-y-2">
              <p className="text-sm text-slate-400">Se coloca a 2D6+2" del centro, en dirección aleatoria.</p>
              <TextDice text="2D6+2" />
            </div>
          )}
          <RollSlot
            key={`sight:${battle.kind}`}
            done={!!battle.notableSight}
            tableId="notable-sights"
            context={context('battle.setup.notable-sights')}
            column={scenarioColumn(battle.kind)}
            onPick={(r) => scenario({ notableSight: r.row.result }, `Notable Sights: ${r.row.result}`)}
          />
          {battle.questFinale ? (
            <p className="text-sm">Objetivo: Fight Off (misión final de la Quest, p.89).</p>
          ) : (
            OBJECTIVE_TABLES[battle.kind] && (
              <>
                <Picked label="Objetivo" tableId={OBJECTIVE_TABLES[battle.kind]!} value={battle.objective} />
                <RollSlot
                  key={`obj:${battle.kind}`}
                  done={!!battle.objective}
                  tableId={OBJECTIVE_TABLES[battle.kind]!}
                  context={context('battle.setup.objective')}
                  onPick={(r) => scenario({ objective: r.row.result }, `Objetivo: ${r.row.result}`)}
                />
              </>
            )
          )}
        </Box>
      )}

      <EnemyBox campaign={campaign} battle={battle} context={context} />

      {battle.enemy && <ForceBox campaign={campaign} battle={battle} context={context} plan={plan} />}

      <Box title="6. Despliegue">
        <DeploymentGuide battle={battle} onEdge={(edge, text) => scenario({ edge }, text)} />
      </Box>

      <CrewBox campaign={campaign} battle={battle} />

      <InitiativeBox campaign={campaign} battle={battle} />

      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          className="btn-primary text-lg"
          disabled={battle.crew.length === 0 || battle.enemies.length === 0}
          onClick={() => act({ type: 'startRounds' })}
        >
          Empezar la batalla →
        </button>
        <button
          type="button"
          className="btn-ghost"
          onClick={() => {
            if (window.confirm('¿Descartar esta batalla? Se puede deshacer desde el diario.'))
              discard(battle.id)
          }}
        >
          Descartar batalla
        </button>
      </div>
    </div>
  )
}

/** Valor elegido de una tabla, con su texto. */
function Picked({ label, tableId, value }: { label: string; tableId: string; value?: string }) {
  if (!value) return null
  const row = getTable(tableId)?.rows.find((r) => r.result === value)
  return (
    <div className="space-y-2">
      <p className="text-sm">
        <span className="text-slate-400">{label}:</span> <strong>{value}</strong>
        {row?.detail && <span className="text-slate-300"> — {row.detail}</span>}
      </p>
      {row?.detail && <TextDice key={value} text={row.detail} />}
    </div>
  )
}

/** Panel de tabla que se pliega una vez elegido el resultado. */
function RollSlot({
  done,
  tableId,
  context,
  column,
  onPick,
}: {
  done: boolean
  tableId: string
  context: TableContext
  column?: string
  onPick(r: ConfirmedRoll): void
}) {
  const [open, setOpen] = useState(!done)
  if (!open)
    return (
      <button type="button" className="btn-ghost -ml-3 text-sm" onClick={() => setOpen(true)}>
        Volver a tirar
      </button>
    )
  return (
    <div className="rounded-lg border border-slate-800 p-3">
      <TablePanel
        tableId={tableId}
        context={context}
        {...(column ? { suggestColumn: (t: TableDef) => (t.id === tableId ? column : undefined) } : {})}
        onConfirmed={(r) => {
          onPick(r)
          setOpen(false)
        }}
      />
    </div>
  )
}

function MissionBox({
  campaign,
  battle,
  scenario,
  context,
}: {
  campaign: Campaign
  battle: Battle
  scenario(patch: ScenarioPatch, text?: string): void
  context(stepId: string): TableContext
}) {
  return (
    <Box title="1. Misión">
      <div role="radiogroup" aria-label="Tipo de misión" className="flex flex-wrap gap-2">
        {MISSION_KINDS.map((k) => (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={battle.kind === k}
            onClick={() => battle.kind !== k && scenario({ kind: k }, `Misión: ${MISSION_LABELS[k]}`)}
            className={`chip ${battle.kind === k ? 'border-sky-500 bg-sky-900/60 text-sky-100' : 'border-slate-700 text-slate-300'}`}
          >
            {MISSION_LABELS[k]}
          </button>
        ))}
      </div>
      {battle.kind === 'quest' && (
        <label className="flex min-h-11 items-center gap-3 text-sm">
          <input
            type="checkbox"
            checked={battle.questFinale}
            onChange={(e) =>
              scenario(
                { questFinale: e.target.checked },
                e.target.checked ? 'Misión final de la Quest' : 'No es la misión final de la Quest',
              )
            }
            className="size-5 accent-sky-500"
          />
          Misión final de la Quest (Fight Off, +1 enemigo, Fearless)
        </label>
      )}
      {battle.kind === 'invasion' && (
        <p className="text-sm text-slate-300">
          Invasion: sin Deployment Conditions ni Notable Sights; dos enemigos más; hay que aguantar 6 rondas y
          no hay condición de victoria (p.92).
        </p>
      )}
      {battle.kind === 'rival' && (
        <>
          <label className="flex flex-wrap items-center gap-2 text-sm">
            Rival
            <select
              aria-label="Rival de la misión"
              className="field"
              value={battle.rivalId ?? ''}
              onChange={(e) => {
                const r = campaign.rivals.find((x) => x.id === e.target.value)
                scenario({ rivalId: r?.id }, r ? `Rival: ${rivalLabel(r)}` : 'Rival sin elegir')
              }}
            >
              <option value="">
                {campaign.rivals.length ? 'Elegir Rival…' : 'No hay Rivales en la hoja'}
              </option>
              {campaign.rivals.map((r) => (
                <option key={r.id} value={r.id}>
                  {rivalLabel(r)}
                </option>
              ))}
            </select>
          </label>
          <Picked label="Ataque del Rival" tableId="rival-attack-type" value={battle.rivalAttack} />
          <RollSlot
            done={!!battle.rivalAttack}
            tableId="rival-attack-type"
            context={context('battle.setup.enemy-type')}
            onPick={(r) => scenario({ rivalAttack: r.row.result }, `Ataque del Rival: ${r.row.result}`)}
          />
          <p className="text-xs text-slate-400">
            Si fuisteis vosotros quienes lo rastreasteis, es siempre un Showdown.
          </p>
        </>
      )}
    </Box>
  )
}

const rivalLabel = (r: Rival) => (r.name ? `${r.name} (${r.enemyType})` : r.enemyType)

/** Elegir el enemigo a mano (Rival, Invasion o cuando ya se sabe). */
function EnemyPicker({ onPick, preferred }: { onPick(e: EnemyType): void; preferred?: string }) {
  const [tableId, setTableId] = useState<string>(ENEMY_TABLES[0])
  const table = getTable(tableId)
  const match = preferred
    ? ENEMY_TABLES.flatMap(
        (id) =>
          getTable(id)
            ?.rows.filter((r) => r.result === preferred)
            .map((r) => ({ id, r })) ?? [],
      )
    : []
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      {match.map(({ id, r }) => (
        <button
          key={id}
          type="button"
          className="btn-secondary"
          onClick={() => onPick(enemyTypeFromRow(id, r))}
        >
          {r.result} (Rival conocido)
        </button>
      ))}
      <select
        aria-label="Tabla de enemigos"
        className="field"
        value={tableId}
        onChange={(e) => setTableId(e.target.value)}
      >
        {ENEMY_TABLES.map((id) => (
          <option key={id} value={id}>
            {getTable(id)?.name}
          </option>
        ))}
      </select>
      <select
        aria-label="Enemigo"
        className="field"
        value=""
        onChange={(e) => {
          const row = table?.rows.find((r) => r.result === e.target.value)
          if (row) onPick(enemyTypeFromRow(tableId, row))
        }}
      >
        <option value="">Elegir enemigo…</option>
        {table?.rows.map((r) => (
          <option key={r.result} value={r.result}>
            {r.result}
          </option>
        ))}
      </select>
    </div>
  )
}

function EnemyBox({ campaign, battle, context }: Props & { context(stepId: string): TableContext }) {
  const act = useBattleAct(battle.id)
  const known = battle.kind === 'rival' || battle.kind === 'invasion'
  const [manual, setManual] = useState(known)
  const pick = (enemy: EnemyType) => act({ type: 'enemyType', enemy })
  const e = battle.enemy
  const rival =
    battle.kind === 'rival'
      ? (campaign.rivals.find((r) => r.id === battle.rivalId) ?? campaign.rivals[0])?.enemyType
      : undefined
  return (
    <Box title="3. Enemigo">
      {e && <EnemyTypeSummary battle={battle} />}
      {!e && !known && !manual && (
        <div className="rounded-lg border border-slate-800 p-3">
          <TablePanel
            tableId="enemy-encounter-category"
            context={context('battle.setup.enemy-type')}
            suggestColumn={(t) =>
              t.id === 'enemy-encounter-category' ? encounterColumn(battle.kind) : undefined
            }
            onConfirmed={(r) => {
              if ((ENEMY_TABLES as readonly string[]).includes(r.table.id))
                pick(enemyTypeFromRow(r.table.id, r.row))
            }}
          />
        </div>
      )}
      {e || known || manual ? (
        <details open={!e}>
          <summary className="cursor-pointer text-sm text-slate-300">
            {e ? 'Cambiar de enemigo' : 'Elegir el enemigo a mano'}
          </summary>
          <div className="pt-2">
            <EnemyPicker onPick={pick} {...(rival ? { preferred: rival } : {})} />
          </div>
        </details>
      ) : (
        <button type="button" className="btn-ghost -ml-3 text-sm" onClick={() => setManual(true)}>
          Ya sé contra quién lucho: elegirlo a mano
        </button>
      )}
    </Box>
  )
}

function EnemyTypeSummary({ battle }: { battle: Battle }) {
  const act = useBattleAct(battle.id)
  const e = battle.enemy!
  const set = (patch: Partial<EnemyType>) => act({ type: 'enemyType', enemy: { ...e, ...patch } })
  const panic =
    e.panic[1] > 0 ? (e.panic[0] === e.panic[1] ? `${e.panic[0]}` : `${e.panic[0]}-${e.panic[1]}`) : '0'
  return (
    <div className="space-y-2 text-sm">
      <p className="text-base">
        <strong>{e.name}</strong> <span className="text-slate-400">({getTable(e.tableId)?.name})</span>
      </p>
      <p>
        Numbers {e.numbers >= 0 ? `+${e.numbers}` : e.numbers} · Panic {panic} · Speed {e.speed}" · Combat{' '}
        {e.combat >= 0 ? `+${e.combat}` : e.combat} · Toughness {e.toughness} · IA {e.ai} · Armas{' '}
        {e.weapons || '—'}
      </p>
      {e.rules && <p className="text-slate-300">{e.rules}</p>}
      <div className="flex flex-wrap gap-4">
        {(
          [
            ['fearless', 'Fearless'],
            ['stubborn', 'Stubborn'],
            ['invasionThreat', 'Invasion Threat'],
          ] as const
        ).map(([k, label]) => (
          <label key={k} className="flex min-h-11 items-center gap-2">
            <input
              type="checkbox"
              checked={e[k]}
              onChange={(ev) => set({ [k]: ev.target.checked })}
              className="size-5 accent-sky-500"
            />
            {label}
          </label>
        ))}
        <label className="flex min-h-11 items-center gap-2">
          Ajuste de Panic
          <input
            type="number"
            className="field w-20"
            value={battle.panicMod}
            onChange={(ev) =>
              act({
                type: 'scenario',
                patch: { panicMod: Number(ev.target.value) || 0 },
                text: `Ajuste de Panic: ${Number(ev.target.value) || 0}`,
              })
            }
          />
        </label>
      </div>
      <p className="text-xs text-slate-400">
        Leído del texto del libro; corrígelo si hace falta. Veteran Opposition (Patrón) es −1 al Panic.
      </p>
    </div>
  )
}

function ForceBox({
  campaign,
  battle,
  context,
  plan,
}: Props & { context(stepId: string): TableContext; plan(p: Partial<ForcePlan>, text?: string): void }) {
  const act = useBattleAct(battle.id)
  const { flags } = useTurnFlags(campaign, battle.turn)
  const enemy = battle.enemy!
  const difficulty = campaign.settings.difficulty
  const code = parseWeaponCode(enemy.weapons)
  const count = battle.forcePlan.count
  const adj = scenarioNumbersMod(battle)
  const specialists = count ? specialistCount(count, difficulty) : 0
  const uniqueAllowed =
    battle.kind !== 'invasion' && (enemy.tableId !== 'roving-threats' || difficulty === 'insanity')
  const [uniqueOpen, setUniqueOpen] = useState(false)
  const weapon = fixedWeapon(enemy) ? enemy.weapons : battle.forcePlan.weapon
  const ready =
    !!count && !!weapon && (specialists === 0 || fixedWeapon(enemy) || !!battle.forcePlan.specialistWeapon)
  const numbersStep = stepById('battle.setup.enemy-numbers')
  const uniqueStep = stepById('battle.setup.unique')

  const generate = () => {
    if (!count || !weapon) return
    const force = buildForce({
      enemy,
      count,
      difficulty,
      weapon,
      ...(battle.forcePlan.specialistWeapon ? { specialistWeapon: battle.forcePlan.specialistWeapon } : {}),
      newId: ulid,
    })
    const uniques = battle.forcePlan.uniques.flatMap((name) => {
      const row = getTable('unique-individuals')?.rows.find((r) => r.result === name)
      return row ? [uniqueFromRow(row, enemy, ulid)] : []
    })
    act({ type: 'setEnemies', enemies: [...force, ...uniques] })
  }

  return (
    <>
      <Box title="4. Número y armas">
        {numbersStep && (
          <CheckPanel
            key={`${enemy.name}:${adj.value}`}
            campaign={campaign}
            turn={battle.turn}
            step={numbersStep}
            flags={flags}
            initialOptions={{ numbers: enemy.numbers, scenario: adj.value }}
            onConfirmed={(res) => {
              if (res.total === undefined) return
              const n = enemyCount(res.total, difficulty)
              plan({ count: n }, `Número de enemigos: ${n}`)
            }}
          />
        )}
        {adj.parts.length > 0 && (
          <p className="text-xs text-slate-400">
            Ajustes del escenario ya incluidos: {adj.parts.join(', ')}.
          </p>
        )}
        <label className="flex flex-wrap items-center gap-2 text-sm">
          Número de enemigos
          <input
            type="number"
            min={1}
            className="field w-24"
            value={count ?? ''}
            onChange={(ev) => {
              const n = Math.max(1, Number(ev.target.value) || 1)
              plan({ count: n }, `Número de enemigos: ${n}`)
            }}
          />
          {count !== undefined && (
            <span className="text-slate-400">
              {specialists} Especialista{specialists === 1 ? '' : 's'}
              {count >= 4 ? ' · un Lugarteniente' : ''}
            </span>
          )}
        </label>

        {code ? (
          <div className="grid gap-3 lg:grid-cols-2">
            <div className="space-y-2">
              <p className="text-sm">
                Arma básica: <strong>{battle.forcePlan.weapon ?? '—'}</strong>
              </p>
              <RollSlot
                key={`w:${enemy.name}`}
                done={!!battle.forcePlan.weapon}
                tableId={weaponTableId(code)}
                context={context('battle.setup.specialists')}
                onPick={(r) => plan({ weapon: r.row.result }, `Arma de los enemigos: ${r.row.result}`)}
              />
            </div>
            {specialists > 0 && (
              <div className="space-y-2">
                <p className="text-sm">
                  Arma de Especialista: <strong>{battle.forcePlan.specialistWeapon ?? '—'}</strong>
                </p>
                <RollSlot
                  key={`s:${enemy.name}`}
                  done={!!battle.forcePlan.specialistWeapon}
                  tableId={specialistTableId(code)}
                  context={context('battle.setup.specialists')}
                  onPick={(r) =>
                    plan({ specialistWeapon: r.row.result }, `Arma de los Especialistas: ${r.row.result}`)
                  }
                />
              </div>
            )}
          </div>
        ) : (
          <p className="text-sm">Arma fija del perfil: {enemy.weapons || '— (anótala en las tarjetas)'}</p>
        )}
      </Box>

      <Box title="5. Unique Individual y fuerza enemiga">
        {uniqueAllowed && uniqueStep && (
          <CheckPanel
            key={`u:${enemy.name}`}
            campaign={campaign}
            turn={battle.turn}
            step={uniqueStep}
            flags={flags}
            initialOptions={{ interested: enemy.tableId === 'interested-parties' }}
            onConfirmed={(res) => setUniqueOpen(!!res.outcome?.success)}
          />
        )}
        {!uniqueAllowed && (
          <p className="text-sm text-slate-400">Sin Unique Individual (Invasion o Roving Threats, p.93).</p>
        )}
        {battle.forcePlan.uniques.length > 0 && (
          <p className="text-sm">
            Acompañan: <strong>{battle.forcePlan.uniques.join(', ')}</strong>{' '}
            <button
              type="button"
              className="btn-ghost min-h-9 text-xs"
              onClick={() => plan({ uniques: [] }, 'Sin Unique Individual')}
            >
              Quitar
            </button>
          </p>
        )}
        {uniqueOpen && (
          <div className="rounded-lg border border-slate-800 p-3">
            <TablePanel
              tableId="unique-individuals"
              context={context('battle.setup.unique')}
              onConfirmed={(r) => {
                plan(
                  { uniques: [...battle.forcePlan.uniques, r.row.result] },
                  `Unique Individual: ${r.row.result}`,
                )
                setUniqueOpen(false)
              }}
            />
          </div>
        )}
        {uniqueAllowed && !uniqueOpen && (
          <button type="button" className="btn-ghost -ml-3 text-sm" onClick={() => setUniqueOpen(true)}>
            Tirar en Unique Individuals
          </button>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <button type="button" className="btn-primary" disabled={!ready} onClick={generate}>
            {battle.enemies.length ? 'Volver a generar la fuerza enemiga' : 'Generar la fuerza enemiga'}
          </button>
          {!ready && <span className="text-sm text-slate-400">Falta el número de enemigos o sus armas.</span>}
        </div>
        {battle.enemies.length > 0 && (
          <div className="grid gap-2 md:grid-cols-2">
            {battle.enemies.map((e) => (
              <EnemyCard
                key={e.id}
                enemy={e}
                onEdit={(p) =>
                  act({
                    type: 'updateCombatant',
                    id: e.id,
                    patch: {
                      name: p.name,
                      profile: { ...e.profile, weapons: p.weapons, combat: p.combat, toughness: p.toughness },
                    },
                  })
                }
              />
            ))}
          </div>
        )}
      </Box>
    </>
  )
}

function CrewBox({ campaign, battle }: Props) {
  const act = useBattleAct(battle.id)
  const roster = rosterOf(campaign)
  const eligible = eligibleCrew(roster)
  const max = campaign.settings.crewSize
  const [picked, setPicked] = useState<string[]>(() =>
    battle.crew.length ? battle.crew.map((c) => c.id) : eligible.slice(0, max).map((c) => c.id),
  )
  const [waiting, setWaiting] = useState<string[]>(() =>
    battle.crew.filter((c) => c.waiting).map((c) => c.id),
  )
  const selected = eligible.filter((c) => picked.includes(c.id))
  const warnings = crewWarnings(selected, max, battle)
  const delayed = battle.deployment === 'Delayed'
  const toggle = (list: string[], id: string, on: boolean) =>
    on ? [...list, id] : list.filter((x) => x !== id)
  return (
    <Box title="7. Tripulación que entra">
      {roster.length === 0 && (
        <p className="text-sm text-slate-400">La hoja no tiene tripulación: añádela en la Hoja de campaña.</p>
      )}
      <ul className="space-y-1">
        {roster.map((c) => {
          const ok = eligible.includes(c)
          return (
            <li key={c.id} className="flex flex-wrap items-center gap-3 text-sm">
              <label className="flex min-h-11 items-center gap-2">
                <input
                  type="checkbox"
                  disabled={!ok}
                  checked={picked.includes(c.id)}
                  onChange={(e) => setPicked((p) => toggle(p, c.id, e.target.checked))}
                  className="size-5 accent-sky-500"
                />
                {c.name}
                <span className="text-slate-400">
                  ({c.species}
                  {!ok ? ` · ${c.status === 'sick-bay' ? 'en Sick Bay' : 'no disponible'}` : ''})
                </span>
              </label>
              {delayed && picked.includes(c.id) && (
                <label className="flex items-center gap-2 text-amber-200">
                  <input
                    type="checkbox"
                    checked={waiting.includes(c.id)}
                    onChange={(e) => setWaiting((w) => toggle(w, c.id, e.target.checked))}
                    className="size-4 accent-amber-500"
                  />
                  Retrasado (Delayed)
                </label>
              )}
            </li>
          )
        })}
      </ul>
      {warnings.length > 0 && (
        <ul className="space-y-1 text-sm text-amber-200">
          {warnings.map((w) => (
            <li key={w}>⚠ {w}</li>
          ))}
        </ul>
      )}
      <button
        type="button"
        className="btn-secondary"
        disabled={selected.length === 0}
        onClick={() =>
          act({
            type: 'setCrew',
            crew: selected.map((c) => ({
              ...crewCombatant(c),
              ...(delayed && waiting.includes(c.id) ? { waiting: true } : {}),
            })),
          })
        }
      >
        {battle.crew.length ? 'Actualizar tripulación' : 'Confirmar tripulación'}
      </button>
      {battle.crew.length > 0 && (
        <p className="text-sm text-slate-300">
          En la batalla: {battle.crew.map((c) => c.name + (c.waiting ? ' (retrasado)' : '')).join(', ')}
        </p>
      )}
    </Box>
  )
}

function InitiativeBox({ campaign, battle }: Props) {
  const act = useBattleAct(battle.id)
  const { flags } = useTurnFlags(campaign, battle.turn)
  const step = stepById('battle.setup.initiative')
  const e = battle.enemy
  const blocked =
    battle.rivalAttack === 'Ambush'
      ? 'Ambush: no se puede tomar la iniciativa (p.91).'
      : /cannot Seize the Initiative/i.test(e?.rules ?? '')
        ? `${e!.name}: no se puede tomar la iniciativa.`
        : undefined
  return (
    <Box title="8. Tomar la iniciativa">
      {blocked ? (
        <p className="text-sm">{blocked}</p>
      ) : (
        step && (
          <CheckPanel
            key={`${e?.name}:${battle.enemies.length}:${battle.crew.length}`}
            campaign={campaign}
            turn={battle.turn}
            step={step}
            flags={flags}
            initialOptions={{
              enemy: e?.seizeMod ?? 0,
              'hired-muscle': e?.tableId === 'hired-muscle',
              outnumbered: battle.enemies.length > battle.crew.length && battle.crew.length > 0,
            }}
            onConfirmed={(res) => act({ type: 'initiative', seized: !!res.outcome?.success })}
          />
        )
      )}
      {/Seize the Initiative roll is always unmodified/i.test(e?.rules ?? '') && (
        <p className="text-sm text-amber-200">{e!.name}: la tirada de iniciativa no lleva modificadores.</p>
      )}
      {battle.initiative?.seized && (
        <p className="text-sm text-emerald-200">
          Tomasteis la iniciativa: al empezar la batalla habrá una fase de Iniciativa antes de la ronda 1, en
          la que cada tripulante puede mover o disparar (los disparos solo impactan con 6 natural).
        </p>
      )}
      {battle.initiative && !battle.initiative.seized && (
        <p className="text-sm text-slate-400">No tomasteis la iniciativa.</p>
      )}
    </Box>
  )
}
