import { useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Button, Field, Modal, Select, Textarea } from '../../components/ui'
import { worksService } from '../../services/works'
import type { WorkCategory, WorkItem } from '../../types/works'
import { emptyWorkItemForm, toWorkItemFormValues, toWorkItemInput, WORK_UNIT_OPTIONS, workItemFormSchema, type WorkItemFormValues } from './schema'

const FORM_ID = 'work-item-form'

function WorkItemForm({
  categories,
  item,
  onSubmit,
}: {
  categories: readonly WorkCategory[]
  item?: WorkItem
  onSubmit: (v: WorkItemFormValues) => void | Promise<void>
}) {
  const {
    register,
    control,
    handleSubmit,
    formState: { errors },
  } = useForm<WorkItemFormValues>({
    resolver: zodResolver(workItemFormSchema),
    defaultValues: item ? toWorkItemFormValues(item) : emptyWorkItemForm(''),
  })

  const options = categories.map((c) => ({ value: c.id, label: `${c.code}, ${c.name}` }))

  return (
    <form id={FORM_ID} onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-[8rem_1fr]">
        <Field label="Code" hint="Ex. GO-01" error={errors.code?.message} {...register('code')} />
        <Field label="Désignation" error={errors.name?.message} {...register('name')} />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Controller
          control={control}
          name="categoryId"
          render={({ field }) => (
            <Select label="Lot" value={field.value} onValueChange={field.onChange} options={options} placeholder="Choisir un lot" error={errors.categoryId?.message} />
          )}
        />
        <Controller
          control={control}
          name="unit"
          render={({ field }) => (
            <Select label="Unité de l’ouvrage" value={field.value} onValueChange={field.onChange} options={WORK_UNIT_OPTIONS} />
          )}
        />
      </div>

      <Textarea
        label="Méthode de métré"
        hint="Comment la quantité est mesurée (surface nette, volume, tracé réel...). Obligatoire."
        error={errors.measureMethod?.message}
        {...register('measureMethod')}
      />
      <Textarea label="Description" hint="Facultatif" error={errors.description?.message} {...register('description')} />
      <label className="flex min-h-touch items-start gap-2 text-sm">
        <input type="checkbox" className="mt-1 h-4 w-4 accent-chantier" {...register('structural')} />
        <span>
          <span className="font-medium">Ouvrage structurel ou sensible</span>
          <span className="block text-xs text-doux">Chaque quantité de métré de cet ouvrage devra être validée par une personne qualifiée.</span>
        </span>
      </label>
    </form>
  )
}

interface WorkItemFormModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  categories: readonly WorkCategory[]
  /** Absent : création. Présent : modification. */
  item?: WorkItem
  onSaved: (item: WorkItem) => void
}

export function WorkItemFormModal({ open, onOpenChange, categories, item, onSaved }: WorkItemFormModalProps) {
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string>()
  const selectable = categories.filter((c) => c.active || c.id === item?.categoryId)

  async function handleSubmit(values: WorkItemFormValues) {
    setSaving(true)
    setError(undefined)
    try {
      const input = toWorkItemInput(values)
      const saved = item ? await worksService.updateItem(item.id, input) : await worksService.createItem(input)
      onSaved(saved)
      onOpenChange(false)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'L’ouvrage n’a pas pu être enregistré. Réessayez.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title={item ? 'Modifier l’ouvrage' : 'Nouvel ouvrage'}
      description={item ? undefined : 'La recette (matériaux) s’ajoute ensuite depuis la fiche de l’ouvrage.'}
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
      <WorkItemForm categories={selectable} item={item} onSubmit={handleSubmit} />
      {error && (
        <p role="alert" className="field-error mt-3">
          {error}
        </p>
      )}
    </Modal>
  )
}