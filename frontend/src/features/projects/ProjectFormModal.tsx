import { errorMessage } from '../../lib/errors'
import { useState } from 'react'
import { Button, Modal } from '../../components/ui'
import { useAsyncData } from '../../hooks/useAsyncData'
import { clientsService } from '../../services/clients'
import { projectsService } from '../../services/projects'
import type { Project } from '../../types/project'
import { ProjectForm } from './ProjectForm'
import { toProjectFormValues, toProjectInput, type ProjectFormValues } from './schema'

interface ProjectFormModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Absent : création. Présent : modification. */
  project?: Project
  onSaved: (project: Project) => void
}

const FORM_ID = 'project-form'

export function ProjectFormModal({ open, onOpenChange, project, onSaved }: ProjectFormModalProps) {
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string>()
  // Clients actifs, plus le client déjà rattaché si on modifie un projet.
  const { data: clients } = useAsyncData(() => clientsService.list({ includeArchived: true }), [])
  const selectable = (clients ?? []).filter((c) => !c.archived || c.id === project?.clientId)

  async function handleSubmit(values: ProjectFormValues) {
    setSaving(true)
    setError(undefined)
    try {
      const input = toProjectInput(values)
      const saved = project ? await projectsService.update(project.id, input) : await projectsService.create(input)
      onSaved(saved)
      onOpenChange(false)
    } catch (e) {
      setError(errorMessage(e, 'Le projet n’a pas pu être enregistré. Vérifiez votre connexion et réessayez.'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title={project ? 'Modifier le projet' : 'Nouveau projet'}
      footer={
        <>
          <Button variant="quiet" onClick={() => onOpenChange(false)}>
            Annuler
          </Button>
          <Button type="submit" form={FORM_ID} loading={saving} disabled={!clients}>
            Enregistrer
          </Button>
        </>
      }
    >
      {clients ? (
        <ProjectForm
          id={FORM_ID}
          clients={selectable}
          defaultValues={project ? toProjectFormValues(project) : undefined}
          onSubmit={handleSubmit}
        />
      ) : (
        <p className="text-sm text-doux">Chargement des clients…</p>
      )}
      {error && (
        <p role="alert" className="field-error mt-3">
          {error}
        </p>
      )}
    </Modal>
  )
}