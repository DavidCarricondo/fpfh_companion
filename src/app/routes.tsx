import { Navigate, type RouteObject } from 'react-router'
import { BattlesPage, CreationPage, LogPage, SheetPage, TurnPage } from '../features/campaign/CampaignPages'
import { HomePage } from '../features/campaign/HomePage'
import { GlossaryPage } from '../features/glossary/GlossaryPage'
import { SettingsPage } from '../features/settings/SettingsPage'
import { TablesPage } from '../features/tables/TablesPage'
import { Layout } from './Layout'
import { NotFoundPage } from './NotFoundPage'

// Hash routing: funciona en cualquier hosting estático y en el build de archivo único (spec §3).
export const routes: RouteObject[] = [
  {
    element: <Layout />,
    children: [
      { path: '/', element: <HomePage /> },
      { path: '/c/:id/create', element: <CreationPage /> },
      { path: '/c/:id/turn', element: <TurnPage /> },
      { path: '/c/:id/log', element: <LogPage /> },
      { path: '/c/:id/sheet', element: <SheetPage /> },
      { path: '/c/:id/battles', element: <BattlesPage /> },
      // Antes, el asistente de batalla tenía su propia pantalla: ahora está en la pestaña del turno.
      { path: '/c/:id/battle', element: <Navigate to="../turn?tab=battle" relative="path" replace /> },
      { path: '/tables', element: <TablesPage /> },
      { path: '/glossary', element: <GlossaryPage /> },
      { path: '/settings', element: <SettingsPage /> },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
]
