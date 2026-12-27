import { errorMessage } from '../../lib/errors'
import { useState } from 'react'
import { Button, Modal } from '../../components/ui'
import { materialsService } from '../../services/catalog'
import type { Material } from '../../types/catalog'
import { MaterialForm } from './MaterialForm'
import { toMaterialFormValues, toMaterialInput, type MaterialFormValues } from './schema'

interface MaterialFormModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Absent : création. Présent : modification. */
  material?: Material
  onSaved: (material: Material) => void
}

const FORM_ID = 'material-form'

export function MaterialFormModal({ open, onOpenChange, material, onSaved }: MaterialFormModalProps) {
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string>()

  async function handleSubmit(values: MaterialFormValues) {
    setSaving(true)
    setError(undefined)
    try {
      const input = toMaterialInput(values)
      const saved = material ? await materialsService.update(material.id, input) : await materialsService.create(input)
      onSaved(saved)
      onOpenChange(false)
    } catch (e) {
      setError(errorMessage(e, 'Le matériau n’a pas pu être enregistré. Vérifiez votre connexion et réessayez.'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title={material ? 'Modifier le matériau' : 'Nouveau matériau'}
      description={material ? undefined : 'Le prix s’ajoute ensuite depuis la fiche du matériau.'}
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
      <MaterialForm id={FORM_ID} defaultValues={material ? toMaterialFormValues(material) : undefined} onSubmit={handleSubmit} />
      {error && (
        <p role="alert" className="field-error mt-3">
          {error}
        </p>
      )}
    </Modal>
  )
}