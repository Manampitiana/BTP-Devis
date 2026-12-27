import { useEffect } from 'react'
import { Controller, useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Field, Select, Textarea } from '../../components/ui'
import { methodsForUnit, METRE_METHODS } from '../../lib/metre'
import { UNITS } from '../../lib/units'
import type { Level, Room } from '../../types/structure'
import type { WorkItem } from '../../types/works'
import { MEASURE_STATUS_OPTIONS } from '../rooms/schema'
import { MetreResultPreview } from './MetreResultPreview'
import { computeFromValues, emptyMetreForm, metreLineSchema, type MetreFormValues } from './schema'

interface MetreLineFormProps {
  id: string
  items: readonly WorkItem[]
  rooms: readonly Room[]
  levels: readonly Level[]
  defaultValues?: MetreFormValues
  /** En modification, l'utilisateur peut aussi changer le statut de la mesure. */
  showStatus: boolean
  onSubmit: (values: MetreFormValues) => void | Promise<void>
}

export function MetreLineForm({ id, items, rooms, levels, defaultValues, showStatus, onSubmit }: MetreLineFormProps) {
  const {
    register,
    control,
    handleSubmit,
    setValue,
    formState: { errors },
  } = useForm<MetreFormValues>({ resolver: zodResolver(metreLineSchema), defaultValues: defaultValues ?? emptyMetreForm() })

  const watched = useWatch({ control })
  const item = items.find((i) => i.id === watched.workItemId)
  const allowed = item ? methodsForUnit(item.unit) : []
  const method = watched.method ?? 'manual'
  const spec = METRE_METHODS[method]

  // Quand l'ouvrage change, la méthode doit rester compatible avec son unité.
  useEffect(() => {
    if (item && !allowed.includes(method)) setValue('method', allowed[0])
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [watched.workItemId])

  const levelName = (levelId: string) => levels.find((l) => l.id === levelId)?.name ?? ''
  const itemOptions = items.map((i) => ({ value: i.id, label: `${i.code}, ${i.name} (${UNITS[i.unit].symbol})` }))
  const methodOptions = allowed.map((m) => ({ value: m, label: METRE_METHODS[m].label }))
  const roomOptions = rooms.map((r) => ({ value: r.id, label: `${levelName(r.levelId)}, ${r.name}` }))

  const labels = { length: 'Longueur', width: 'Largeur', height: 'Hauteur', value: `Quantité${item ? ` (${UNITS[item.unit].symbol})` : ''}` }

  return (
    <form id={id} onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
      <Controller
        control={control}
        name="workItemId"
        render={({ field }) => (
          <Select label="Ouvrage" value={field.value} onValueChange={field.onChange} options={itemOptions} placeholder="Choisir un ouvrage" error={errors.workItemId?.message} />
        )}
      />

      <Controller
        control={control}
        name="method"
        render={({ field }) => (
          <Select
            label="Méthode de métré"
            value={item ? field.value : ''}
            onValueChange={field.onChange}
            options={methodOptions}
            placeholder="Choisissez d’abord un ouvrage"
            disabled={!item}
            hint={item ? `Méthode documentée de l’ouvrage : ${item.measureMethod}` : undefined}
          />
        )}
      />

      {item && spec.needsRoom && (
        <Controller
          control={control}
          name="roomId"
          render={({ field }) => (
            <Select
              label="Pièce"
              value={field.value ?? ''}
              onValueChange={field.onChange}
              options={roomOptions}
              placeholder="Choisir une pièce"
              error={errors.roomId?.message}
              hint={roomOptions.length === 0 ? 'Ce projet n’a pas encore de pièce : ajoutez-en dans la fiche projet.' : undefined}
            />
          )}
        />
      )}

      {item && spec.fields.length > 0 && (
        <div className={spec.fields.length === 1 ? '' : 'grid grid-cols-3 gap-3'}>
          {spec.fields.map((f) => (
            <Field
              key={f}
              label={labels[f]}
              suffix={f === 'value' ? undefined : 'm'}
              numeric
              error={errors[f]?.message}
              {...register(f)}
            />
          ))}
        </div>
      )}

      {item && <MetreResultPreview computation={computeFromValues(watched, items, rooms)} />}

      <Textarea label="Note" hint="Facultatif : hypothèse, origine de la quantité." error={errors.note?.message} {...register('note')} />

      {showStatus && (
        <Controller
          control={control}
          name="status"
          render={({ field }) => (
            <Select
              label="Statut de la mesure"
              value={field.value}
              onValueChange={field.onChange}
              options={MEASURE_STATUS_OPTIONS}
              hint="Modifier la quantité remet automatiquement la mesure à vérifier."
            />
          )}
        />
      )}
    </form>
  )
}