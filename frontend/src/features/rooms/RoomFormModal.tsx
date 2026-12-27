import { errorMessage } from '../../lib/errors'
import { useState } from 'react'
import { Button, Modal } from '../../components/ui'
import { formatDate } from '../../lib/dates'
import { structureService } from '../../services/structure'
import type { Level, Room } from '../../types/structure'
import { RoomForm } from './RoomForm'
import { toRoomFormValues, toRoomInput, type RoomFormValues } from './schema'

interface RoomFormModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  projectId: string
  levels: readonly Level[]
  /** Niveau présélectionné à la création. */
  levelId: string
  room?: Room
  onSaved: (room: Room) => void
  onRequestDelete: (room: Room) => void
}

const FORM_ID = 'room-form'

export function RoomFormModal({ open, onOpenChange, projectId, levels, levelId, room, onSaved, onRequestDelete }: RoomFormModalProps) {
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string>()

  async function handleSubmit(values: RoomFormValues) {
    setSaving(true)
    setError(undefined)
    try {
      const input = toRoomInput(values, projectId)
      const saved = room ? await structureService.updateRoom(room.id, input) : await structureService.createRoom(input)
      onSaved(saved)
      onOpenChange(false)
    } catch (e) {
      setError(errorMessage(e, 'La pièce n’a pas pu être enregistrée. Vérifiez votre connexion et réessayez.'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title={room ? `Modifier ${room.name}` : 'Nouvelle pièce'}
      description={room ? `Dernière saisie par ${room.recordedBy}, le ${formatDate(room.recordedAt)}.` : undefined}
      footer={
        <>
          {room && (
            <Button variant="quiet" className="mr-auto text-brique" onClick={() => onRequestDelete(room)}>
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
      <RoomForm
        id={FORM_ID}
        levels={levels}
        defaultLevelId={levelId}
        defaultValues={room ? toRoomFormValues(room) : undefined}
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