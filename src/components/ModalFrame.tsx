import * as Dialog from '@radix-ui/react-dialog'
import type { ReactNode } from 'react'

/** Diálogo centrado con título (dentro de un `Dialog.Root`). */
export function ModalFrame({
  title,
  children,
  wide,
}: {
  title: string
  children: ReactNode
  wide?: boolean
}) {
  return (
    <Dialog.Portal>
      <Dialog.Overlay className="fixed inset-0 z-40 bg-black/60" />
      <Dialog.Content
        aria-describedby={undefined}
        className={`fixed top-1/2 left-1/2 z-50 max-h-[90dvh] ${
          wide ? 'w-[min(44rem,calc(100vw-2rem))]' : 'w-[min(32rem,calc(100vw-2rem))]'
        } -translate-x-1/2 -translate-y-1/2 space-y-4 overflow-y-auto rounded-xl border border-slate-700 bg-slate-950 p-5`}
      >
        <Dialog.Title className="text-lg font-semibold">{title}</Dialog.Title>
        {children}
      </Dialog.Content>
    </Dialog.Portal>
  )
}
