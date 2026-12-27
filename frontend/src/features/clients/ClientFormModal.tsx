import { errorMessage } from '../../lib/errors'
import { useState } from 'react'
import { Button, Modal } from '../../components/ui'
import { clientsService } from '../../services/clients'
import type { Client } from '../../types/client'
import { ClientForm } from './ClientForm'
import { toClientInput, toFormValues, type ClientFormValues } from './schema'

interface ClientFormModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Absent : création. Présent : modification. */
  client?: Client
  onSaved: (client: Client) => void
}

const FORM_ID = 'client-form'

export function ClientFormModal({ open, onOpenChange, client, onSaved }: ClientFormModalProps) {
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string>()

  async function handleSubmit(values: ClientFormValues) {
    setSaving(true)
    setError(undefined)
    try {
      const input = toClientInput(values)
      const saved = client ? await clientsService.update(client.id, input) : await clientsService.create(input)
      onSaved(saved)
      onOpenChange(false)
    } catch (e) {
      setError(errorMessage(e, 'Le client n’a pas pu être enregistré. Vérifiez votre connexion et réessayez.'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title={client ? 'Modifier le client' : 'Nouveau client'}
      footer={
        <>
          <Button variant="quiet" onClick={() => onOpenChange(false)}>
            Annuler
          </Button>
          <Button type="submit" form={FORM_ID} loading={saving}>
            Enregistrer
          </Button>
        </>
      }
    >
      <ClientForm id={FORM_ID} defaultValues={client ? toFormValues(client) : undefined} onSubmit={handleSubmit} />
      {error && (
        <p role="alert" className="field-error mt-3">
          {error}
        </p>
      )}
    </Modal>
  )
}