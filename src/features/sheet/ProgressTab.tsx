/**
 * Pestaña Progreso (F2.1): condición de victoria, Quest, invasiones, Stars of the Story,
 * descripción de la tripulación y automatismos.
 */
import { STARS, rosterOf, type CampaignSheet, type Quest, type VictoryCounter } from '../../engine/campaign'
import { STAR_LABELS, VICTORY_LABELS, type SheetOp } from '../../engine/sheet'
import { Card, NumberField, Row, TextField, Toggle } from './fields'
import { findVictoryCondition, VICTORY_CONDITIONS, victoryProgress } from '../../engine/automation'

interface TabProps {
  sheet: CampaignSheet
  apply(ops: SheetOp[]): void
}

const emptyQuest: Quest = { active: true, questRumors: 0, finaleNext: false, offWorld: false }

export function ProgressTab({ sheet, apply }: TabProps) {
  const quest = sheet.quest
  const setQuest = (patch: Partial<Quest>) =>
    apply([{ op: 'setQuest', quest: { ...(quest ?? emptyQuest), ...patch } }])
  const upgrades = sheet.crew.reduce((n, c) => n + c.upgradesBought, 0)
  const insanity = sheet.settings.difficulty === 'insanity'
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card title="Condición de victoria">
        <VictoryPicker sheet={sheet} apply={apply} />
        <TextField
          label="Condición de victoria"
          placeholder="Sin condición de victoria"
          value={sheet.settings.victory ?? ''}
          onCommit={(victory) => apply([{ op: 'updateSettings', patch: { victory: victory || undefined } }])}
          className="w-full"
        />
        <Row label="Turnos jugados">
          <span className="font-mono text-lg">{Math.max(0, sheet.turn - 1)}</span>
        </Row>
        {(Object.keys(VICTORY_LABELS) as VictoryCounter[]).map((k) => (
          <Row key={k} label={VICTORY_LABELS[k][0]!.toUpperCase() + VICTORY_LABELS[k].slice(1)}>
            <NumberField
              label={VICTORY_LABELS[k]}
              value={sheet.victoryProgress[k] ?? 0}
              onCommit={(v) =>
                apply([{ op: 'adjustVictory', counter: k, amount: v - (sheet.victoryProgress[k] ?? 0) }])
              }
            />
          </Row>
        ))}
        <Row label="Mejoras de personaje">
          <span className="font-mono text-lg">{upgrades}</span>
          <span className="text-sm text-slate-400">
            (máx. de un tripulante: {Math.max(0, ...sheet.crew.map((c) => c.upgradesBought))})
          </span>
        </Row>
      </Card>

      <Card
        title="Quest"
        actions={
          <Toggle
            label="Quest activa"
            checked={!!quest?.active}
            onChange={(active) =>
              apply([{ op: 'setQuest', quest: active ? { ...(quest ?? emptyQuest), active } : null }])
            }
          />
        }
      >
        {quest?.active ? (
          <>
            <Row label="Quest Rumors">
              <NumberField
                label="Quest Rumors"
                value={quest.questRumors}
                onCommit={(questRumors) => setQuest({ questRumors })}
              />
            </Row>
            <Row label="La próxima es la final">
              <Toggle
                label="La próxima es la final"
                checked={quest.finaleNext}
                onChange={(finaleNext) => setQuest({ finaleNext })}
              />
            </Row>
            <Row label="Sigue en otro mundo">
              <Toggle
                label="Sigue en otro mundo"
                checked={quest.offWorld}
                onChange={(offWorld) => setQuest({ offWorld })}
              />
            </Row>
          </>
        ) : (
          <p className="text-sm text-slate-400">
            Sin Quest activa. Los Rumors se cuentan arriba, en Recursos.
          </p>
        )}
      </Card>

      <Card title="Invasiones seguidas (Galactic War)">
        {sheet.invadedWorlds.length === 0 && (
          <p className="text-sm text-slate-500">Ningún planeta invadido en seguimiento.</p>
        )}
        {sheet.invadedWorlds.map((iw) => (
          <Row key={iw.worldId} label={sheet.worlds.find((w) => w.id === iw.worldId)?.name ?? 'Mundo'}>
            <span className="text-sm text-slate-400">Bonus</span>
            <NumberField
              label="Bonus de Galactic War"
              value={iw.warBonus}
              onCommit={(warBonus) => apply([{ op: 'setInvaded', worldId: iw.worldId, warBonus }])}
            />
            <button
              type="button"
              className="btn-ghost text-sm"
              onClick={() => apply([{ op: 'setInvaded', worldId: iw.worldId, warBonus: null }])}
            >
              Dejar de seguir
            </button>
          </Row>
        ))}
        {sheet.worlds.some((w) => !sheet.invadedWorlds.some((iw) => iw.worldId === w.id)) && (
          <select
            aria-label="Seguir la invasión de un mundo"
            value=""
            onChange={(e) =>
              e.target.value && apply([{ op: 'setInvaded', worldId: e.target.value, warBonus: 0 }])
            }
            className="field"
          >
            <option value="">Seguir un mundo invadido…</option>
            {sheet.worlds
              .filter((w) => !sheet.invadedWorlds.some((iw) => iw.worldId === w.id))
              .map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
          </select>
        )}
      </Card>

      <Card title="Stars of the Story">
        {insanity ? (
          <p className="text-sm text-slate-400">En Insanity no hay Stars of the Story (p.65).</p>
        ) : (
          STARS.map((star) => (
            <Row key={star} label={STAR_LABELS[star]}>
              <Toggle
                label={STAR_LABELS[star]}
                checked={sheet.starsOfTheStory[star]}
                on="Usada"
                off="Disponible"
                onChange={(used) => apply([{ op: 'setStar', star, used }])}
              />
            </Row>
          ))
        )}
      </Card>

      <Card title="La tripulación">
        <p className="text-sm text-slate-400">
          {rosterOf(sheet).length} tripulantes en activo · Flavor de la Crew Table (p.31)
        </p>
        {(['metThrough', 'characterizedAs'] as const).map((k) => (
          <Row key={k} label={k === 'metThrough' ? 'We met through' : 'Characterized as'}>
            <TextField
              label={k === 'metThrough' ? 'We met through' : 'We are best characterized as'}
              value={sheet.flavor?.[k] ?? ''}
              onCommit={(v) =>
                apply([
                  {
                    op: 'setFlavor',
                    flavor: { metThrough: '', characterizedAs: '', ...sheet.flavor, [k]: v },
                  },
                ])
              }
              className="min-w-0 flex-1"
            />
          </Row>
        ))}
      </Card>

      <Card title="Automatismos">
        <Row label="Llevar la hoja y deducir">
          <Toggle
            label="Automatismos de la hoja"
            checked={sheet.settings.automation}
            onChange={(automation) => apply([{ op: 'updateSettings', patch: { automation } }])}
          />
        </Row>
        <p className="text-sm text-slate-400">
          Con los automatismos, la guía deduce de la hoja las preguntas de cada fase (¿tienes Rivales?, ¿hay
          alguien en Sick Bay?…), aplica los efectos de las tablas al confirmar y calcula los checks.
          Desactívalos para jugar como en la v1.
        </p>
      </Card>
    </div>
  )
}

function VictoryPicker({ sheet, apply }: TabProps) {
  const known = findVictoryCondition(sheet.settings.victory)
  const progress = victoryProgress(sheet)
  return (
    <div className="space-y-2">
      <select
        aria-label="Condición de victoria del libro"
        value={known?.id ?? ''}
        onChange={(e) => {
          const v = VICTORY_CONDITIONS.find((x) => x.id === e.target.value)
          apply([{ op: 'updateSettings', patch: { victory: v?.label } }])
        }}
        className="field w-full"
      >
        <option value="">
          {sheet.settings.victory && !known ? 'Condición propia (texto)' : 'Sin condición de victoria'}
        </option>
        {VICTORY_CONDITIONS.map((v) => (
          <option key={v.id} value={v.id}>
            {v.label}
          </option>
        ))}
      </select>
      {progress && (
        <div className="space-y-1">
          <p className="text-sm">
            {progress.value} / {progress.condition.target}
            {progress.done && (
              <span className="ml-2 font-semibold text-emerald-300">¡Conseguida! (Elite Rank, p.65)</span>
            )}
          </p>
          <div className="h-2 overflow-hidden rounded bg-slate-800" aria-hidden>
            <div
              className="h-full bg-accent"
              style={{ width: `${(100 * progress.value) / progress.condition.target}%` }}
            />
          </div>
        </div>
      )}
    </div>
  )
}
