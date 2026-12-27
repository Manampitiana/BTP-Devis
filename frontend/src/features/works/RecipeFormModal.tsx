import { errorMessage } from '../../lib/errors'
import { useState } from 'react'
import { Controller, useFieldArray, useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Plus, Trash2 } from 'lucide-react'
import { Alert, Button, Field, Modal, Select } from '../../components/ui'
import { UNITS } from '../../lib/units'
import { worksService } from '../../services/works'
import type { Material } from '../../types/catalog'
import type { WorkItem } from '../../types/works'
import { recipeFormSchema, toComponents, toRecipeFormValues, type RecipeFormValues } from './schema'

const FORM_ID = 'recipe-form'

function RecipeForm({ item, materials, onSubmit }: { item: WorkItem; materials: readonly Material[]; onSubmit: (v: RecipeFormValues) => void | Promise<void> }) {
  const {
    register,
    control,
    handleSubmit,
    formState: { errors },
  } = useForm<RecipeFormValues>({
    resolver: zodResolver(recipeFormSchema),
    defaultValues: item.components.length ? toRecipeFormValues(item) : { components: [{ materialId: '', quantity: '', lossPct: '0', technicalRef: '' }] },
  })
  const { fields, append, remove } = useFieldArray({ control, name: 'components' })
  const watched = useWatch({ control, name: 'components' })

  const options = materials.map((m) => ({ value: m.id, label: `${m.name} (${UNITS[m.useUnit].symbol})` }))

  return (
    <form id={FORM_ID} onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
      <Alert>
        Aucune quantité n’est préremplie : saisissez les dosages et pertes documentés par votre entreprise et validés par une personne qualifiée.
      </Alert>

      <ul className="space-y-3">
        {fields.map((f, i) => {
          const e = errors.components?.[i]
          const chosen = materials.find((m) => m.id === watched?.[i]?.materialId)
          return (
            <li key={f.id} className="space-y-3 border border-trait p-3">
              <Controller
                control={control}
                name={`components.${i}.materialId`}
                render={({ field }) => (
                  <Select label="Matériau" value={field.value} onValueChange={field.onChange} options={options} placeholder="Choisir un matériau" error={e?.materialId?.message} />
                )}
              />
              <div className="grid grid-cols-2 gap-3">
                <Field
                  label={`Quantité par ${UNITS[item.unit].symbol} d’ouvrage`}
                  suffix={chosen ? UNITS[chosen.useUnit].symbol : undefined}
                  numeric
                  error={e?.quantity?.message}
                  {...register(`components.${i}.quantity`)}
                />
                <Field label="Perte" suffix="%" numeric error={e?.lossPct?.message} {...register(`components.${i}.lossPct`)} />
              </div>
              <Field label="Référence technique" hint="Facultatif : fiche, avis, étude d’origine." error={e?.technicalRef?.message} {...register(`components.${i}.technicalRef`)} />
              <Button variant="quiet" className="text-brique" onClick={() => remove(i)}>
                <Trash2 size={16} aria-hidden /> Retirer ce composant
              </Button>
            </li>
          )
        })}
      </ul>

      {errors.components?.message && (
        <p role="alert" className="field-error">
          {errors.components.message}
        </p>
      )}

      <Button variant="secondary" onClick={() => append({ materialId: '', quantity: '', lossPct: '0', technicalRef: '' })}>
        <Plus size={16} aria-hidden /> Ajouter un composant
      </Button>
    </form>
  )
}

interface RecipeFormModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  item: WorkItem
  materials: readonly Material[]
  onSaved: () => void
}

export function RecipeFormModal({ open, onOpenChange, item, materials, onSaved }: RecipeFormModalProps) {
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string>()

  async function handleSubmit(values: RecipeFormValues) {
    setSaving(true)
    setError(undefined)
    try {
      await worksService.saveRecipe(item.id, toComponents(values))
      onSaved()
      onOpenChange(false)
    } catch (e) {
      setError(errorMessage(e, 'La recette n’a pas pu être enregistrée. Réessayez.'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title={`Recette : ${item.name}`}
      description="Après enregistrement, la recette repasse en brouillon et doit être revérifiée."
      footer={
        <>
          <Button variant="quiet" onClick={() => onOpenChange(false)}>
            Annuler
          </Button>
          <Button type="submit" form={FORM_ID} loading={saving}>
            Enregistrer la recette
          </Button>
        </>
      }
    >
      <RecipeForm item={item} materials={materials} onSubmit={handleSubmit} />
      {error && (
        <p role="alert" className="field-error mt-3">
          {error}
        </p>
      )}
    </Modal>
  )
}