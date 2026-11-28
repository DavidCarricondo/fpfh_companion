import { createHashRouter, RouterProvider } from 'react-router'
import { PersistenceGate } from './PersistenceGate'
import { routes } from './routes'

const router = createHashRouter(routes)

export function App() {
  return (
    <PersistenceGate>
      <RouterProvider router={router} />
    </PersistenceGate>
  )
}
