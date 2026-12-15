/**
 * Hoja de campaña (#/c/:id/sheet, spec §7 y F2.1–F2.3).
 */
import * as Tabs from '@radix-ui/react-tabs'
import { useState } from 'react'
import { useAppStore } from '../../store/campaign'
import type { Campaign } from '../../store/types'
import { CrewTab } from './CrewTab'
import { ExportSheetDialog } from './ExportSheetDialog'
import { ContactsTab, WorldsTab } from './ContactsTab'
import { Card, NumberField, Row } from './fields'
import { useApplySheet } from './useApplySheet'
import { ProgressTab } from './ProgressTab'
import { ShipTab, StashTab } from './ShipTab'

const TABS = [
  { id: 'crew', label: 'Tripulación' },
  { id: 'ship', label: 'Nave' },
  { id: 'stash', label: 'Stash' },
  { id: 'contacts', label: 'Contactos' },
  { id: 'worlds', label: 'Mundos' },
  { id: 'progress', label: 'Progreso' },
] as const

export function SheetView({ campaign, initialTab }: { campaign: Campaign; initialTab?: string }) {
  const [tab, setTab] = useState<string>(() => (TABS.some((t) => t.id === initialTab) ? initialTab! : 'crew'))
  const applyRaw = useApplySheet(campaign.id)
  // Ediciones a mano: en el diario salen como «Hoja» y entran en la exportación.
  const apply = (ops: Parameters<typeof applyRaw>[0]) => {
    applyRaw(ops, { manual: true })
  }
  const props = { sheet: campaign, apply }
  const battles = useAppStore((s) => s.battles)
  return (
    <div className="space-y-4">
      <Card title="Recursos" actions={<ExportSheetDialog campaign={campaign} />}>
        <div className="flex flex-wrap gap-x-8 gap-y-2">
          <Row label="Créditos">
            <NumberField
              label="Créditos"
              value={campaign.credits}
              onCommit={(value) => apply([{ op: 'setCounter', counter: 'credits', value }])}
            />
          </Row>
          <Row label="Puntos de historia">
            <NumberField
              label="Puntos de historia"
              value={campaign.storyPoints}
              onCommit={(value) => apply([{ op: 'setCounter', counter: 'storyPoints', value }])}
            />
          </Row>
          <Row label="Rumors">
            <NumberField
              label="Rumors"
              value={campaign.rumors}
              onCommit={(value) => apply([{ op: 'setCounter', counter: 'rumors', value }])}
            />
          </Row>
        </div>
      </Card>
      <Tabs.Root value={tab} onValueChange={setTab} className="space-y-4">
        <Tabs.List
          className="flex flex-wrap gap-1 border-b border-slate-800"
          aria-label="Secciones de la hoja"
        >
          {TABS.map((t) => (
            <Tabs.Trigger
              key={t.id}
              value={t.id}
              className="min-h-11 border-b-2 border-transparent px-4 font-medium text-slate-400 data-[state=active]:border-sky-500 data-[state=active]:text-slate-50"
            >
              {t.label}
            </Tabs.Trigger>
          ))}
        </Tabs.List>
        <Tabs.Content value="crew">
          <CrewTab {...props} />
        </Tabs.Content>
        <Tabs.Content value="ship">
          <ShipTab {...props} />
        </Tabs.Content>
        <Tabs.Content value="stash">
          <StashTab {...props} />
        </Tabs.Content>
        <Tabs.Content value="contacts">
          <ContactsTab
            {...props}
            campaignId={campaign.id}
            battles={Object.values(battles)
              .filter((b) => b.campaignId === campaign.id)
              .sort((a, b) => b.turn - a.turn || (a.id < b.id ? 1 : -1))}
          />
        </Tabs.Content>
        <Tabs.Content value="worlds">
          <WorldsTab {...props} />
        </Tabs.Content>
        <Tabs.Content value="progress">
          <ProgressTab {...props} />
        </Tabs.Content>
      </Tabs.Root>
    </div>
  )
}
