import { useState } from 'react'
import { Alert, Button, Modal } from '../../components/ui'

export interface TemporaryPassword {
  name: string
  email: string
  password: string
}

interface TemporaryPasswordModalProps {
  /** Présent : la fenêtre est ouverte. Le mot de passe n'existe plus nulle part après sa fermeture. */
  value: TemporaryPassword | null
  onClose: () => void
}

/**
 * Affiche UNE SEULE FOIS le mot de passe provisoire d'un compte tout juste créé (le serveur ne le garde pas
 * en clair). L'administrateur le transmet à la personne, qui devra le changer dès sa première connexion.
 */
export function TemporaryPasswordModal({ value, onClose }: TemporaryPasswordModalProps) {
  const [status, setStatus] = useState<'idle' | 'copied' | 'failed'>('idle')

  async function copy() {
    if (!value) return
    try {
      await navigator.clipboard.writeText(value.password)
      setStatus('copied')
    } catch {
      setStatus('failed')
    }
  }

  function close() {
    setStatus('idle')
    onClose()
  }

  return (
    <Modal
      open={value !== null}
      onOpenChange={(open) => !open && close()}
      title="Compte créé"
      description={value ? `${value.name} (${value.email})` : undefined}
      footer={
        <>
          <Button variant="secondary" onClick={copy}>
            Copier le mot de passe
          </Button>
          <Button onClick={close}>J’ai noté le mot de passe</Button>
        </>
      }
    >
      <Alert>Ce mot de passe ne sera plus jamais affiché. Transmettez-le à la personne par un canal sûr.</Alert>
      <p className="num select-all break-all border border-trait bg-beton px-3 py-3 text-lg font-semibold" aria-label="Mot de passe provisoire">
        {value?.password}
      </p>
      <p className="mt-3 text-sm text-doux">Elle devra le remplacer par son propre mot de passe à sa première connexion.</p>
      <p role="status" className="mt-2 text-sm font-medium">
        {status === 'copied' && 'Copié dans le presse-papiers.'}
        {status === 'failed' && 'Copie impossible : sélectionnez le mot de passe et copiez-le à la main.'}
      </p>
    </Modal>
  )
}