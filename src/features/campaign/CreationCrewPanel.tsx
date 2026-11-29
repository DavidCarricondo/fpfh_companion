/**
 * Creación guiada (F2.4–F2.6): la tripulación que construyen las tiradas de la Parte 1,
 * el Líder, el reparto del equipo inicial y el aviso de armas High-tech.
 */
import { useState } from 'react'
import { Link } from 'react-router'
import { isBot, rosterOf } from '../../engine/campaign'
import { formatStat, type SheetOp } from '../../engine/sheet'
import { useAppStore } from '../../store/campaign'
import { CREATION_TURN, type Campaign } from '../../store/types'
import { highTechSwaps, leaderOps, savvyRaised } from './creation'
import { TextField } from '../sheet/fields'
import { ItemsList } from '../sheet/ItemsList'
import { useApplySheet } from '../sheet/useApplySheet'

export function CreationCrewPanel({ campaign }: { campaign: Campaign }) {
  const apply = useApplySheet(campaign.id)
  const log = useAppStore((s) => s.log)
  const [open, setOpen] = useState(true)
  const roster = rosterOf(campaign)
  const swaps = highTechSwaps(log, campaign.id)
  const allowed = roster.filter(savvyRaised).length
  const applyOps = (ops: SheetOp[]) => {
    apply(ops, { turn: CREATION_TURN, phase: 'creation' })
  }

  return (
    <section className="rounded-xl border border-slate-800 p-3" aria-label="Tripulación en creación">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          className="btn-ghost -ml-2"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
        >
          {open ? '▾' : '▸'} Tripulación: {roster.length} de {campaign.settings.crewSize}
        </button>
        <span className="text-sm text-slate-400">
          {campaign.credits} créditos · {campaign.storyPoints} puntos de historia · {campaign.stash.length}{' '}
          objetos en el Stash
          {campaign.ship ? ` · ${campaign.ship.type}` : ''}
        </span>
        <Link to={`/c/${campaign.id}/sheet`} className="ml-auto text-sm text-sky-400 underline">
          Abrir la hoja
        </Link>
      </div>
      {swaps > allowed && (
        <p className="mt-2 rounded bg-amber-900/40 px-3 py-2 text-sm text-amber-200" role="status">
          Has hecho {swaps} tirada{swaps === 1 ? '' : 's'} en High-tech Weapon en lugar de Military Weapon,
          pero solo {allowed} tripulante{allowed === 1 ? '' : 's'} subi{allowed === 1 ? 'ó' : 'eron'} Savvy al
          crearse (p.28).
        </p>
      )}
      {open && (
        <div className="mt-3 grid gap-4 lg:grid-cols-[3fr_2fr]">
          <div className="space-y-2">
            {roster.length === 0 && (
              <p className="text-sm text-slate-400">
                Tira en Crew Type (Paso 1): al confirmar, cada resultado crea un tripulante con su perfil.
                Background, Motivation y Class se aplican al tripulante que elijas.
              </p>
            )}
            <ul className="space-y-2">
              {roster.map((c) => (
                <li key={c.id} className="space-y-1 rounded-lg bg-slate-900 p-2">
                  <div className="flex flex-wrap items-center gap-2">
                    {c.isLeader && <span title="Líder">★</span>}
                    <TextField
                      label={`Nombre de ${c.name}`}
                      value={c.name}
                      onCommit={(name) =>
                        name && applyOps([{ op: 'updateCharacter', id: c.id, patch: { name } }])
                      }
                      className="min-w-0 flex-1"
                    />
                    <span className="text-sm text-slate-300">{c.species}</span>
                    {!c.isLeader && (
                      <button
                        type="button"
                        className="btn-ghost text-sm"
                        onClick={() => applyOps(leaderOps(campaign, c.id))}
                      >
                        Hacer Líder{isBot(c) ? '' : ' (+1 Luck)'}
                      </button>
                    )}
                  </div>
                  <p className="text-xs text-slate-400">
                    {[c.background, c.motivation, c.class].filter(Boolean).join(' · ') ||
                      (isBot(c) ? 'Bot: sin tiradas de origen' : 'Sin Background, Motivation ni Class')}
                    {' · '}
                    {(['reactions', 'speed', 'combat', 'toughness', 'savvy', 'luck'] as const)
                      .map((s) => formatStat(s, c.stats[s]))
                      .join(' / ')}
                    {c.xp ? ` · ${c.xp} XP` : ''}
                    {savvyRaised(c) ? ' · subió Savvy' : ''}
                    {c.equipment.length ? ` · ${c.equipment.map((i) => i.name).join(', ')}` : ''}
                  </p>
                </li>
              ))}
            </ul>
          </div>
          <div className="space-y-2">
            <h3 className="text-sm font-semibold text-slate-300">Stash: repartir el equipo (Mover a…)</h3>
            <ItemsList sheet={campaign} items={campaign.stash} apply={applyOps} />
          </div>
        </div>
      )}
    </section>
  )
}
