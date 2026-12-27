import { errorMessage } from '../../lib/errors'
import { useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Button, Field, Modal, Select } from '../../components/ui'
import { useAsyncData } from '../../hooks/useAsyncData'
import { estimatesService } from '../../services/estimates'
import { projectsService } from '../../services/projects'
import type { Estimate } from '../../types/estimate'
import type { Project } from '../../types/project'
import { loadMetreSections } from './importMetre'
import { createEstimateSchema, type CreateEstimateValues } from './schema'

const FORM_ID = 'create-estimate-form'

function CreateForm({ projects, onSubmit }: { projects: readonly Project[]; onSubmit: (v: CreateEstimateValues) => void | Promise<void> }) {
  const {
    register,
    control,
    handleSubmit,
    formState: { errors },
  } = useForm<CreateEstimateValues>({
    resolver: zodResolver(createEstimateSchema),
    defaultValues: { projectId: '', title: '', prefill: true },
  })
  const options = projects.map((p) => ({ value: p.id, label: `${p.reference}, ${p.name}` }))

  return (
    <form id={FORM_ID} onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
      <Controller
        control={control}
        name="projectId"
        render={({ field }) => (
          <Select label="Projet" value={field.value} onValueChange={field.onChange} options={options} placeholder="Choisir un projet" error={errors.projectId?.message} />
        )}
      />
      <Field label="Objet du devis" hint="Par exemple : Gros œuvre et revêtements." error={errors.title?.message} {...register('title')} />
      <label className="flex min-h-touch items-start gap-2 text-sm">
        <input type="checkbox" className="mt-1 h-4 w-4 accent-chantier" {...register('prefill')} />
        <span>
          <span className="font-medium">Préremplir depuis le métré</span>
          <span className="block text-xs text-doux">
            Importe les lignes validées, ou calculées sur un ouvrage non structurel. Les mesures à vérifier restent exclues.
          </span>
        </span>
      </label>
    </form>
  )
}

interface CreateEstimateModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onCreated: (estimate: Estimate) => void
}

export function CreateEstimateModal({ open, onOpenChange, onCreated }: CreateEstimateModalProps) {
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string>()
  const { data: projects } = useAsyncData(() => projectsService.list(), [])

  async function handleSubmit(values: CreateEstimateValues) {
    setSaving(true)
    setError(undefined)
    try {
      // Avec le serveur, c'est lui qui importe et valorise le métré ; sinon l'aperçu se calcule dans le navigateur.
      const serverImport = typeof estimatesService.importMetre === 'function'
      const sections = values.prefill && !serverImport ? (await loadMetreSections(values.projectId, new Set())).sections : []
      const created = await estimatesService.create({
        projectId: values.projectId,
        title: values.title,
        sections,
        importMetre: values.prefill && serverImport,
      })
      onCreated(created)
      onOpenChange(false)
    } catch (e) {
      setError(errorMessage(e, 'Le devis n’a pas pu être créé. Vérifiez votre connexion et réessayez.'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title="Nouveau devis"
      footer={
        <>
          <Button variant="quiet" onClick={() => onOpenChange(false)}>
            Annuler
          </Button>
          <Button type="submit" form={FORM_ID} loading={saving} disabled={!projects}>
            Créer le devis
          </Button>
        </>
      }
    >
      {projects ? <CreateForm projects={projects} onSubmit={handleSubmit} /> : <p className="text-sm text-doux">Chargement des projets…</p>}
      {error && (
        <p role="alert" className="field-error mt-3">
          {error}
        </p>
      )}
    </Modal>
  )
}