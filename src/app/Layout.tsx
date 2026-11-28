import { NavLink, Outlet } from 'react-router'
import { ToastHost } from '../components/ToastHost'
import { useWakeLock } from '../lib/wakeLock'
import { useUiStore } from '../store/ui'
import { useDocumentPrefs } from './useDocumentPrefs'

const link = ({ isActive }: { isActive: boolean }) =>
  `inline-flex min-h-11 items-center rounded-md px-3 text-sm font-medium ${
    isActive ? 'bg-slate-700 text-slate-50' : 'text-slate-300 hover:bg-slate-800'
  }`

export function Layout() {
  useDocumentPrefs()
  return (
    <div className="flex h-full flex-col bg-slate-950 text-slate-100">
      <header className="flex flex-wrap items-center gap-2 border-b border-slate-800 px-4 py-2">
        <span className="mr-auto font-semibold tracking-wide">Five Parsecs Companion</span>
        <WakeLockToggle />
        <nav className="flex gap-1" aria-label="Principal">
          <NavLink to="/" end className={link}>
            Inicio
          </NavLink>
          <NavLink to="/tables" className={link}>
            Tablas
          </NavLink>
          <NavLink to="/glossary" className={link}>
            Glosario
          </NavLink>
          <NavLink to="/settings" className={link}>
            Ajustes
          </NavLink>
        </nav>
      </header>
      <main className="flex min-h-0 flex-1 flex-col overflow-y-auto p-4">
        <Outlet />
      </main>
      <ToastHost />
    </div>
  )
}

/** Interruptor de "pantalla siempre encendida", siempre a la vista durante la sesión. */
function WakeLockToggle() {
  const enabled = useUiStore((s) => s.wakeLock)
  const setPref = useUiStore((s) => s.setPref)
  const status = useWakeLock(enabled)
  if (!('wakeLock' in navigator)) return null
  const title =
    status === 'on'
      ? 'La pantalla no se apagará'
      : status === 'error'
        ? 'El navegador no ha permitido mantener la pantalla encendida'
        : 'La pantalla se apaga como siempre'
  return (
    <button
      type="button"
      aria-pressed={enabled}
      title={title}
      onClick={() => setPref('wakeLock', !enabled)}
      className={`chip ${
        enabled ? 'border-sky-500 bg-sky-900/60 text-sky-100' : 'border-slate-700 text-slate-400'
      }`}
    >
      Pantalla encendida{status === 'error' ? ' (!)' : ''}
    </button>
  )
}
