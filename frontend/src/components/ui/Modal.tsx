import type { ReactNode } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { X } from 'lucide-react'

interface ModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  description?: string
  children?: ReactNode
  /** Boutons d'action, alignés à droite. */
  footer?: ReactNode
}

/**
 * Fenêtre modale accessible (focus piégé, Échap, retour du focus) fondée sur Radix.
 * Mobile : feuille ancrée en bas. Ordinateur : centrée.
 */
export function Modal({ open, onOpenChange, title, description, children, footer }: ModalProps) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40" style={{ backgroundColor: 'rgb(18 35 59 / 0.55)' }} />
        <Dialog.Content
          {...(description ? {} : { 'aria-describedby': undefined })}
          className="panel panel-cote fixed bottom-0 left-0 z-50 flex max-h-[90dvh] w-full flex-col md:bottom-auto md:left-1/2 md:top-1/2 md:max-w-lg md:-translate-x-1/2 md:-translate-y-1/2"
          style={{ paddingBottom: 'var(--safe-bottom)' }}
        >
          <div className="flex items-start justify-between gap-4 border-b border-trait p-5">
            <div>
              <Dialog.Title className="font-display text-xl font-bold">{title}</Dialog.Title>
              {description && <Dialog.Description className="mt-1 text-sm text-doux">{description}</Dialog.Description>}
            </div>
            <Dialog.Close className="btn-quiet -mr-2 -mt-2 min-w-touch px-0" aria-label="Fermer">
              <X size={18} aria-hidden />
            </Dialog.Close>
          </div>
          {children && <div className="overflow-y-auto p-5">{children}</div>}
          {footer && <div className="flex flex-wrap justify-end gap-3 border-t border-trait p-4">{footer}</div>}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}