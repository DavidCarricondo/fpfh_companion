/**
 * Ajustes (F1.22): tema, tamaño de letra, pantalla siempre encendida, pasos no aplicables,
 * copias de seguridad y borrar datos.
 */
import * as Dialog from '@radix-ui/react-dialog'
import { useState, type ReactNode } from 'react'
import { contentVersion, tables } from '../../content'
import { useAppStore } from '../../store/campaign'
import { useUiStore } from '../../store/ui'
import { exportBackup } from '../backup/exportBackup'
import { ImportButton } from '../backup/ImportButton'
import { STORAGE_TEXT } from '../labels'

interface Option<T extends string> {
  value: T
  label: string
}

function Choice<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: T
  options: Option<T>[]
  onChange(v: T): void
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <span>{label}</span>
      <div role="radiogroup" aria-label={label} className="flex gap-1.5">
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={value === o.value}
            onClick={() => onChange(o.value)}
            className={`chip ${
              value === o.value
                ? 'border-sky-500 bg-sky-900/60 text-sky-100'
                : 'border-slate-700 text-slate-300'
            }`}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="space-y-3 rounded-xl border border-slate-800 p-4">
      <h2 className="text-sm font-semibold tracking-wide text-slate-400 uppercase">{title}</h2>
      {children}
    </section>
  )
}

export function SettingsPage() {
  const theme = useUiStore((s) => s.theme)
  const fontSize = useUiStore((s) => s.fontSize)
  const wakeLock = useUiStore((s) => s.wakeLock)
  const inapplicable = useUiStore((s) => s.inapplicable)
  const storage = useUiStore((s) => s.storage)
  const setPref = useUiStore((s) => s.setPref)
  const setInapplicable = useUiStore((s) => s.setInapplicable)
  const campaigns = useAppStore((s) => s.campaigns)
  const ids = Object.keys(campaigns)
  const wakeLockSupported = 'wakeLock' in navigator

  return (
    <div className="mx-auto w-full max-w-2xl space-y-4">
      <h1 className="text-2xl font-semibold">Ajustes</h1>

      <Section title="Apariencia">
        <Choice
          label="Tema"
          value={theme}
          options={[
            { value: 'dark', label: 'Oscuro' },
            { value: 'light', label: 'Claro' },
          ]}
          onChange={(v) => setPref('theme', v)}
        />
        <Choice
          label="Tamaño de letra"
          value={fontSize}
          options={[
            { value: 'normal', label: 'Normal' },
            { value: 'large', label: 'Grande' },
          ]}
          onChange={(v) => setPref('fontSize', v)}
        />
      </Section>

      <Section title="En la mesa">
        <Choice
          label="Pantalla siempre encendida"
          value={wakeLock ? 'on' : 'off'}
          options={[
            { value: 'off', label: 'No' },
            { value: 'on', label: 'Sí' },
          ]}
          onChange={(v) => setPref('wakeLock', v === 'on')}
        />
        {!wakeLockSupported && (
          <p className="text-sm text-amber-200">Este navegador no permite mantener la pantalla encendida.</p>
        )}
        <Choice
          label="Pasos que no aplican"
          value={inapplicable}
          options={[
            { value: 'dim', label: 'Atenuar' },
            { value: 'hide', label: 'Ocultar' },
          ]}
          onChange={setInapplicable}
        />
      </Section>

      <Section title="Datos">
        <p className="text-sm text-slate-300">
          Las campañas se guardan solo en este dispositivo. {STORAGE_TEXT[storage]}
        </p>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className="btn-secondary"
            disabled={ids.length === 0}
            onClick={() => exportBackup(ids)}
          >
            Exportar todas las campañas
          </button>
          <ImportButton />
          <DeleteAllDialog count={ids.length} onExport={() => exportBackup(ids)} />
        </div>
      </Section>

      <Section title="Contenido">
        <p className="text-sm text-slate-300">
          {tables.length} tablas · versión del contenido <code className="font-mono">{contentVersion}</code>
        </p>
      </Section>
    </div>
  )
}

const CONFIRM_WORD = 'BORRAR'

function DeleteAllDialog({ count, onExport }: { count: number; onExport(): void }) {
  const deleteAll = useAppStore((s) => s.deleteAll)
  const resetPrefs = useUiStore((s) => s.resetPrefs)
  const showToast = useUiStore((s) => s.showToast)
  const [open, setOpen] = useState(false)
  const [confirm, setConfirm] = useState('')
  return (
    <Dialog.Root
      open={open}
      onOpenChange={(o) => {
        setOpen(o)
        setConfirm('')
      }}
    >
      <Dialog.Trigger className="btn-ghost text-red-300">Borrar todos los datos</Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/60" />
        <Dialog.Content
          aria-describedby={undefined}
          className="fixed top-1/2 left-1/2 z-50 w-[min(30rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 space-y-4 rounded-xl border border-slate-700 bg-slate-950 p-5"
        >
          <Dialog.Title className="text-lg font-semibold">Borrar todos los datos</Dialog.Title>
          <p className="text-slate-300">
            Se borrarán {count === 1 ? 'la campaña' : `las ${count} campañas`}, sus diarios y las preferencias
            de este dispositivo. No se puede deshacer. Escribe <strong>{CONFIRM_WORD}</strong> para confirmar.
          </p>
          {count > 0 && (
            <button type="button" className="btn-secondary" onClick={onExport}>
              Exportar copia antes de borrar
            </button>
          )}
          <input
            aria-label="Confirmación"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            className="field w-full"
          />
          <div className="flex justify-end gap-2">
            <Dialog.Close className="btn-ghost">Cancelar</Dialog.Close>
            <button
              type="button"
              className="btn-danger"
              disabled={confirm.trim().toUpperCase() !== CONFIRM_WORD}
              onClick={() => {
                deleteAll()
                resetPrefs()
                setOpen(false)
                showToast({ text: 'Datos borrados.' })
              }}
            >
              Borrar todo
            </button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
