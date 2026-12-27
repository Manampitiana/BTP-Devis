import { Controller, useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Field, Select } from '../../components/ui'
import { UNITS, type Unit } from '../../lib/units'
import {
  CATEGORY_OPTIONS,
  EMPTY_MATERIAL_FORM,
  materialFormSchema,
  needsFactor,
  UNIT_OPTIONS,
  type MaterialFormValues,
} from './schema'

interface MaterialFormProps {
  id: string
  defaultValues?: MaterialFormValues
  onSubmit: (values: MaterialFormValues) => void | Promise<void>
}

export function MaterialForm({ id, defaultValues, onSubmit }: MaterialFormProps) {
  const {
    register,
    control,
    handleSubmit,
    watch,
    formState: { errors },
  } = useForm<MaterialFormValues>({
    resolver: zodResolver(materialFormSchema),
    defaultValues: defaultValues ?? EMPTY_MATERIAL_FORM,
  })

  const purchase = watch('purchaseUnit') as Unit
  const use = watch('useUnit') as Unit
  const factorRequired = needsFactor(purchase, use)

  return (
    <form id={id} onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
      <Field label="Nom du matériau" error={errors.name?.message} {...register('name')} />

      <div className="grid gap-4 sm:grid-cols-2">
        <Controller
          control={control}
          name="category"
          render={({ field }) => (
            <Select
              label="Catégorie"
              value={field.value}
              onValueChange={field.onChange}
              options={CATEGORY_OPTIONS}
              placeholder="Choisir"
              error={errors.category?.message}
            />
          )}
        />
        <Field label="Marque" hint="Facultatif" error={errors.brand?.message} {...register('brand')} />
      </div>

      <Field
        label="Spécification"
        hint="Dimensions, qualité, conditionnement (ex. sac de 50 kg)."
        error={errors.specification?.message}
        {...register('specification')}
      />

      <div className="grid gap-4 sm:grid-cols-2">
        <Controller
          control={control}
          name="purchaseUnit"
          render={({ field }) => (
            <Select label="Unité d’achat" value={field.value} onValueChange={field.onChange} options={UNIT_OPTIONS} />
          )}
        />
        <Controller
          control={control}
          name="useUnit"
          render={({ field }) => (
            <Select label="Unité d’usage" value={field.value} onValueChange={field.onChange} options={UNIT_OPTIONS} />
          )}
        />
      </div>

      {factorRequired && (
        <Field
          label={`Combien de ${UNITS[use].symbol} dans 1 ${UNITS[purchase].symbol} ?`}
          suffix={UNITS[use].symbol}
          numeric
          hint={`Ce facteur dépend du produit (ex. 1 sac = 50 kg). Il n’est jamais déduit automatiquement.`}
          error={errors.factor?.message}
          {...register('factor')}
        />
      )}
    </form>
  )
}