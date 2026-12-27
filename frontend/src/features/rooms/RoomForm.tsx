import { Controller, useFieldArray, useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Plus, Trash2 } from 'lucide-react'
import { Button, Field, Select } from '../../components/ui'
import { computeRoom } from '../../lib/rooms'
import type { Level } from '../../types/structure'
import { MetrePreview } from './MetrePreview'
import {
  emptyRoomForm,
  MEASURE_STATUS_OPTIONS,
  roomFormSchema,
  SOURCE_OPTIONS,
  toDims,
  type RoomFormValues,
} from './schema'

interface RoomFormProps {
  id: string
  levels: readonly Level[]
  defaultLevelId: string
  defaultValues?: RoomFormValues
  onSubmit: (values: RoomFormValues) => void | Promise<void>
}

export function RoomForm({ id, levels, defaultLevelId, defaultValues, onSubmit }: RoomFormProps) {
  const {
    register,
    control,
    handleSubmit,
    formState: { errors },
  } = useForm<RoomFormValues>({
    resolver: zodResolver(roomFormSchema),
    defaultValues: defaultValues ?? emptyRoomForm(defaultLevelId),
  })
  const { fields, append, remove } = useFieldArray({ control, name: 'openings' })

  const watched = useWatch({ control })
  const dims = toDims(watched)
  const calc = dims ? computeRoom(dims) : null

  const levelOptions = levels.map((l) => ({ value: l.id, label: l.name }))

  return (
    <form id={id} onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Nom de la pièce" error={errors.name?.message} {...register('name')} />
        <Controller
          control={control}
          name="levelId"
          render={({ field }) => (
            <Select
              label="Niveau"
              value={field.value}
              onValueChange={field.onChange}
              options={levelOptions}
              error={errors.levelId?.message}
            />
          )}
        />
      </div>

      <div className="grid grid-cols-1 gap-3 xs:grid-cols-3">
        <Field label="Longueur" suffix="m" numeric error={errors.length?.message} {...register('length')} />
        <Field label="Largeur" suffix="m" numeric error={errors.width?.message} {...register('width')} />
        <Field label="Hauteur" suffix="m" numeric error={errors.height?.message} {...register('height')} />
      </div>

      <fieldset>
        <legend className="field-label">Ouvertures (portes, fenêtres)</legend>
        {fields.length === 0 && <p className="field-hint">Aucune ouverture. Elles seront déduites de la surface des murs.</p>}
        <ul className="space-y-3">
          {fields.map((f, i) => {
            const e = errors.openings?.[i]
            return (
              <li key={f.id} className="border border-trait p-3">
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div className="col-span-2 sm:col-span-1">
                    <Field label="Désignation" error={e?.label?.message} {...register(`openings.${i}.label`)} />
                  </div>
                  <Field label="Largeur (m)" numeric error={e?.width?.message} {...register(`openings.${i}.width`)} />
                  <Field label="Hauteur (m)" numeric error={e?.height?.message} {...register(`openings.${i}.height`)} />
                  <Field label="Quantité" inputMode="numeric" error={e?.quantity?.message} {...register(`openings.${i}.quantity`)} />
                </div>
                <Button variant="quiet" className="mt-2 text-brique" onClick={() => remove(i)}>
                  <Trash2 size={16} aria-hidden /> Retirer cette ouverture
                </Button>
              </li>
            )
          })}
        </ul>
        {errors.openings?.message && (
          <p role="alert" className="field-error">
            {errors.openings.message}
          </p>
        )}
        <Button
          variant="secondary"
          className="mt-3"
          onClick={() => append({ label: '', width: '', height: '', quantity: '1' })}
        >
          <Plus size={16} aria-hidden /> Ajouter une ouverture
        </Button>
      </fieldset>

      <MetrePreview calc={calc} />

      <div className="grid gap-4 sm:grid-cols-2">
        <Controller
          control={control}
          name="source"
          render={({ field }) => (
            <Select label="Provenance des dimensions" value={field.value} onValueChange={field.onChange} options={SOURCE_OPTIONS} />
          )}
        />
        <Controller
          control={control}
          name="status"
          render={({ field }) => (
            <Select label="Statut de la mesure" value={field.value} onValueChange={field.onChange} options={MEASURE_STATUS_OPTIONS} />
          )}
        />
      </div>
      <Field
        label="Précision sur la source"
        hint="Par exemple : plan indice B, relevé du 12 octobre."
        error={errors.sourceNote?.message}
        {...register('sourceNote')}
      />
    </form>
  )
}