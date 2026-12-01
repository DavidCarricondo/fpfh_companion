/**
 * Pantallas de una campaña: Creación (#/c/:id/create), Turno (#/c/:id/turn), Diario (#/c/:id/log),
 * Hoja (#/c/:id/sheet, v2) y Batalla (#/c/:id/battle, v3).
 */
import * as Tabs from '@radix-ui/react-tabs'
import { useState, type ReactNode } from 'react'
import { Link, NavLink, useParams, useSearchParams } from 'react-router'
import { useAppStore } from '../../store/campaign'
import { CREATION_TURN, type Campaign } from '../../store/types'
import { ChecklistView } from '../checklist/ChecklistView'
import { useProgress } from '../checklist/useTurnFlags'
import { TURN_TABS, type TurnTab } from '../labels'
import { LogList } from '../log/LogList'
import { logToMarkdown, markdownFileName } from '../log/markdown'
import { downloadText } from '../../lib/download'
import { exportBackup, needsBackup } from '../backup/exportBackup'
import { NewTurnDialog } from './NewTurnDialog'
import { ResourceBar } from '../sheet/ResourceBar'
import { CreationCrewPanel } from './CreationCrewPanel'
import { warnings } from '../../engine/automation'
import { progressKey } from '../../store/campaign'
import { SheetView } from '../sheet/SheetPage'
import { BattleView } from '../battle/BattleView'
import { useTurnBattle } from '../battle/hooks'

const sub = ({ isActive }: { isActive: boolean }) =>
  `inline-flex min-h-11 items-center rounded-md px-3 text-sm ${
    isActive ? 'bg-slate-800 text-slate-50' : 'text-slate-400 hover:bg-slate-900'
  }`

function CampaignShell({
  children,
  actions,
}: {
  children: (c: Campaign) => ReactNode
  actions?: (c: Campaign) => ReactNode
}) {
  const { id = '' } = useParams()
  const campaign = useAppStore((s) => s.campaigns[id])
  if (!campaign) {
    return (
      <section className="mx-auto max-w-2xl space-y-4">
        <h1 className="text-2xl font-semibold">Campaña no encontrada</h1>
        <Link to="/" className="text-sky-400 underline">
          Volver al inicio
        </Link>
      </section>
    )
  }
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <h1 className="text-xl font-semibold">{campaign.name}</h1>
        <nav className="flex gap-1" aria-label="Secciones de la campaña">
          <NavLink to={`/c/${campaign.id}/create`} className={sub}>
            Creación
          </NavLink>
          <NavLink to={`/c/${campaign.id}/turn`} className={sub}>
            Turno {campaign.turn}
          </NavLink>
          <NavLink to={`/c/${campaign.id}/log`} className={sub}>
            Diario
          </NavLink>
          <NavLink to={`/c/${campaign.id}/sheet`} className={sub}>
            Hoja
          </NavLink>
          <NavLink to={`/c/${campaign.id}/battle`} className={sub}>
            Batalla
          </NavLink>
        </nav>
        <ResourceBar campaign={campaign} />
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {needsBackup(campaign.turn, campaign.lastBackup?.turn) && (
            <button
              type="button"
              onClick={() => exportBackup([campaign.id])}
              className="rounded-full border border-amber-800 bg-amber-950/40 px-3 py-1 text-sm text-amber-200 hover:bg-amber-900/40"
              title="Exportar copia de seguridad"
            >
              {campaign.lastBackup
                ? `Sin copia desde el turno ${campaign.lastBackup.turn} · Exportar`
                : 'Sin copia de seguridad · Exportar'}
            </button>
          )}
          {actions?.(campaign)}
        </div>
      </div>
      {campaign.settings.automation && <Warnings campaign={campaign} />}
      {children(campaign)}
    </div>
  )
}

/** Avisos preventivos (F2.17). */
function Warnings({ campaign }: { campaign: Campaign }) {
  const traveling = useAppStore((s) => !!s.progress[progressKey(campaign.id, campaign.turn)]?.flags.traveling)
  const list = warnings(campaign, { traveling })
  if (list.length === 0) return null
  return (
    <ul className="flex flex-wrap gap-2" aria-label="Avisos">
      {list.map((w) => (
        <li
          key={w}
          className="rounded-full border border-amber-800 bg-amber-950/40 px-3 py-1 text-xs text-amber-200"
        >
          {w}
        </li>
      ))}
    </ul>
  )
}

export function CreationPage() {
  return (
    <CampaignShell>
      {(c) => (
        <>
          {c.settings.automation && <CreationCrewPanel campaign={c} />}
          <ChecklistView key={c.id} campaign={c} turn={CREATION_TURN} phases={['creation']} />
        </>
      )}
    </CampaignShell>
  )
}

function TabLabel({ campaign, tab }: { campaign: Campaign; tab: TurnTab }) {
  const { done, total } = useProgress(campaign, campaign.turn, tab.phases)
  return (
    <>
      {tab.label}
      <span className="ml-2 text-xs text-slate-400">
        {done}/{total}
      </span>
    </>
  )
}

export function TurnPage() {
  const [params] = useSearchParams()
  const [tab, setTab] = useState(() => {
    const t = params.get('tab')
    return TURN_TABS.some((x) => x.id === t) ? t! : 'travel'
  })
  return (
    <CampaignShell actions={(c) => <NewTurnDialog campaign={c} onDone={() => setTab('travel')} />}>
      {(c) => (
        <Tabs.Root value={tab} onValueChange={setTab} className="flex min-h-0 flex-1 flex-col gap-3">
          <Tabs.List className="flex flex-wrap gap-1 border-b border-slate-800" aria-label="Fases del turno">
            {TURN_TABS.map((t) => (
              <Tabs.Trigger
                key={t.id}
                value={t.id}
                className="min-h-11 border-b-2 border-transparent px-4 font-medium text-slate-400 data-[state=active]:border-sky-500 data-[state=active]:text-slate-50"
              >
                <TabLabel campaign={c} tab={t} />
              </Tabs.Trigger>
            ))}
          </Tabs.List>
          {TURN_TABS.map((t) => (
            <Tabs.Content key={t.id} value={t.id} className="flex min-h-0 flex-1 flex-col gap-3">
              {t.id === 'battle' && <BattleLink campaign={c} />}
              <ChecklistView
                campaign={c}
                turn={c.turn}
                phases={t.phases}
                {...(t.extraFlags ? { extraFlags: t.extraFlags } : {})}
              />
            </Tabs.Content>
          ))}
        </Tabs.Root>
      )}
    </CampaignShell>
  )
}

/** Acceso al asistente de batalla desde la pestaña Batalla del turno. */
function BattleLink({ campaign }: { campaign: Campaign }) {
  const battle = useTurnBattle(campaign.id, campaign.turn)
  const state = !battle
    ? 'Prepara el escenario y lleva las rondas con el asistente.'
    : battle.stage === 'setup'
      ? 'Batalla en preparación.'
      : battle.stage === 'rounds'
        ? `Batalla en curso: ronda ${battle.round}.`
        : 'Batalla cerrada: el resultado ya está en la post-batalla.'
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-xl border border-sky-900 bg-sky-950/30 p-3">
      <p className="text-sm">{state}</p>
      <Link to={`/c/${campaign.id}/battle`} className="btn-primary ml-auto">
        {battle ? 'Abrir el asistente de batalla' : 'Asistente de batalla'} →
      </Link>
    </div>
  )
}

export function BattlePage() {
  return <CampaignShell>{(c) => <BattleView campaign={c} />}</CampaignShell>
}

export function SheetPage() {
  const [params] = useSearchParams()
  const tab = params.get('tab')
  return (
    <CampaignShell>{(c) => <SheetView campaign={c} {...(tab ? { initialTab: tab } : {})} />}</CampaignShell>
  )
}

export function LogPage() {
  return <CampaignShell>{(c) => <LogView campaign={c} />}</CampaignShell>
}

function LogView({ campaign }: { campaign: Campaign }) {
  const addNote = useAppStore((s) => s.addNote)
  const [text, setText] = useState('')
  const exportMarkdown = () => {
    const now = new Date()
    downloadText(markdownFileName(campaign, now), logToMarkdown(campaign, useAppStore.getState().log, now))
  }
  return (
    <div className="mx-auto w-full max-w-3xl space-y-4">
      <div className="flex justify-end gap-2">
        <button type="button" className="btn-secondary" onClick={exportMarkdown}>
          Exportar Markdown
        </button>
        <button type="button" className="btn-secondary" onClick={() => exportBackup([campaign.id])}>
          Exportar JSON
        </button>
      </div>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          if (!text.trim()) return
          addNote({ campaignId: campaign.id, turn: campaign.turn, text })
          setText('')
        }}
      >
        <input
          aria-label="Nueva nota"
          placeholder="Nota libre para el turno actual…"
          value={text}
          onChange={(e) => setText(e.target.value)}
          className="field flex-1"
        />
        <button type="submit" className="btn-primary" disabled={!text.trim()}>
          Añadir nota
        </button>
      </form>
      <CampaignNotes campaign={campaign} />
      <LogList campaignId={campaign.id} />
    </div>
  )
}

/** Notas libres de la campaña (F1.2). Se guardan al salir del campo. */
function CampaignNotes({ campaign }: { campaign: Campaign }) {
  const setCampaignNotes = useAppStore((s) => s.setCampaignNotes)
  const [text, setText] = useState(campaign.notes ?? '')
  return (
    <label className="block space-y-1">
      <span className="text-sm text-slate-400">Notas de la campaña</span>
      <textarea
        value={text}
        rows={3}
        placeholder="Deudas, pistas, cosas que recordar…"
        onChange={(e) => setText(e.target.value)}
        onBlur={() => setCampaignNotes(campaign.id, text)}
        className="field block w-full py-2"
      />
    </label>
  )
}
