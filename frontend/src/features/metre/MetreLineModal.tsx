import { errorMessage } from '../../lib/errors'
import { useState } from 'react'
import { Button, Modal } from '../../components/ui'
import { formatDate } from '../../lib/dates'
import { initialStatus, METRE_METHODS } from '../../lib/metre'
import { metreService } from '../../services/metre'
import type { MetreLine } from '../../types/metre'
import type { MeasurementStatus, Level, Room } from '../../types/structure'
import type { WorkItem } from '../../types/works'
import { MetreLineForm } from './MetreLineForm'
import { computeFromValues, toInputs, toMetreFormValues, type MetreFormValues } from './schema'

interface MetreLineModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  projectId: string
  items: readonly WorkItem[]
  rooms: readonly Room[]
  levels: readonly Level[]
  line?: MetreLine
  onSaved: (line: MetreLine) => void
  onRequestDelete: (line: MetreLine) => void
}

const FORM_ID = 'metre-line-form'

export function MetreLineModal({ open, onOpenChange, projectId, items, rooms, levels, line, onSaved, onRequestDelete }: MetreLineModalProps) {
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string>()

  async function handleSubmit(values: MetreFormValues) {
    setError(undefined)
    const computed = computeFromValues(values, items, rooms)
    if (!computed || !computed.ok) {
      setError(computed && !computed.ok ? computed.error : 'Le calcul est impossible avec ces données.')
      return
    }
    const { result } = computed.value

    // Si la quantité ou son origine change, la mesure doit être revérifiée : on ignore le statut choisi.
    const changed =
      !line ||
      line.workItemId !== values.workItemId ||
      line.method !== values.method ||
      (line.roomId ?? '') !== (values.roomId ?? '') ||
      line.result.value !== result.value
    const status: MeasurementStatus = changed ? initialStatus(result) : (values.status as MeasurementStatus)

    setSaving(true)
    try {
      const input = {
        projectId,
        workItemId: values.workItemId,
        roomId: METRE_METHODS[values.method].needsRoom ? values.roomId : undefined,
        method: values.method,
        inputs: toInputs(values),
        result,
        status,
        note: values.note?.trim() || undefined,
      }
      const saved = line ? await metreService.update(line.id, input) : await metreService.create(input)
      onSaved(saved)
      onOpenChange(false)
    } catch (e) {
      setError(errorMessage(e, 'La ligne n’a pas pu être enregistrée. Vérifiez votre connexion et réessayez.'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title={line ? 'Modifier la ligne de métré' : 'Nouvelle ligne de métré'}
      description={
        line
          ? `Saisie par ${line.recordedBy}, le ${formatDate(line.recordedAt)}${line.validatedAt ? `. Validée par ${line.validatedBy}, le ${formatDate(line.validatedAt)}` : ''}.`
          : undefined
      }
      footer={
        <>
          {line && (
            <Button variant="quiet" className="mr-auto text-brique" onClick={() => onRequestDelete(line)}>
              Supprimer
            </Button>
          )}
          <Button variant="quiet" onClick={() => onOpenChange(false)}>
            Annuler
          </Button>
          <Button type="submit" form={FORM_ID} loading={saving}>
            Enregistrer
          </Button>
        </>
      }
    >
      <MetreLineForm
        id={FORM_ID}
        items={items}
        rooms={rooms}
        levels={levels}
        defaultValues={line ? toMetreFormValues(line) : undefined}
        showStatus={Boolean(line)}
        onSubmit={handleSubmit}
      />
      {error && (
        <p role="alert" className="field-error mt-3">
          {error}
        </p>
      )}
    </Modal>
  )
}