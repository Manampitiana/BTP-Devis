import { errorMessage } from '../../lib/errors'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Button, Field, Modal } from '../../components/ui'
import { structureService } from '../../services/structure'
import type { Level } from '../../types/structure'

const schema = z.object({ name: z.string().trim().min(1, 'Saisissez le nom du niveau') })
type Values = z.infer<typeof schema>

interface LevelFormModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  projectId: string
  /** Absent : création. Présent : renommage. */
  level?: Level
  onSaved: (message: string) => void
}

const FORM_ID = 'level-form'

function LevelForm({ projectId, level, onDone, onSaved }: Omit<LevelFormModalProps, 'open' | 'onOpenChange'> & { onDone: () => void }) {
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string>()
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<Values>({ resolver: zodResolver(schema), defaultValues: { name: level?.name ?? '' } })

  async function submit(values: Values) {
    setSaving(true)
    setError(undefined)
    try {
      if (level) await structureService.updateLevel(level.id, values.name)
      else await structureService.createLevel(projectId, values.name)
      onSaved(level ? 'Niveau renommé.' : `Niveau « ${values.name.trim()} » ajouté.`)
      onDone()
    } catch (e) {
      setError(errorMessage(e, 'Le niveau n’a pas pu être enregistré. Réessayez.'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <form id={FORM_ID} onSubmit={handleSubmit(submit)} noValidate>
        <Field
          label="Nom du niveau"
          hint="Par exemple : Sous-sol, Rez-de-chaussée, Étage 1, Toiture."
          error={errors.name?.message}
          {...register('name')}
        />
        {error && (
          <p role="alert" className="field-error mt-3">
            {error}
          </p>
        )}
      </form>
      <div className="mt-5 flex justify-end gap-3">
        <Button variant="quiet" onClick={onDone}>
          Annuler
        </Button>
        <Button type="submit" form={FORM_ID} loading={saving}>
          Enregistrer
        </Button>
      </div>
    </>
  )
}

export function LevelFormModal({ open, onOpenChange, projectId, level, onSaved }: LevelFormModalProps) {
  return (
    <Modal open={open} onOpenChange={onOpenChange} title={level ? 'Renommer le niveau' : 'Nouveau niveau'}>
      <LevelForm projectId={projectId} level={level} onSaved={onSaved} onDone={() => onOpenChange(false)} />
    </Modal>
  )
}