import { Controller, useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Field, Select } from '../../components/ui'
import { CLIENT_TYPE_OPTIONS, clientFormSchema, EMPTY_CLIENT_FORM, type ClientFormValues } from './schema'

interface ClientFormProps {
  /** Permet à un bouton extérieur (pied de la modale) de soumettre ce formulaire. */
  id: string
  defaultValues?: Partial<ClientFormValues>
  onSubmit: (values: ClientFormValues) => void | Promise<void>
}

export function ClientForm({ id, defaultValues, onSubmit }: ClientFormProps) {
  const {
    register,
    control,
    handleSubmit,
    watch,
    formState: { errors },
  } = useForm<ClientFormValues>({
    resolver: zodResolver(clientFormSchema),
    defaultValues: { ...EMPTY_CLIENT_FORM, ...defaultValues },
  })

  const isCompany = watch('type') === 'entreprise'

  return (
    <form id={id} onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
      <Controller
        control={control}
        name="type"
        render={({ field }) => (
          <Select label="Type de client" value={field.value} onValueChange={field.onChange} options={CLIENT_TYPE_OPTIONS} />
        )}
      />

      <Field
        label={isCompany ? 'Raison sociale' : 'Nom complet'}
        autoComplete="off"
        error={errors.name?.message}
        {...register('name')}
      />

      {isCompany && <Field label="Personne à contacter" error={errors.contactName?.message} {...register('contactName')} />}

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Téléphone" type="tel" autoComplete="off" error={errors.phone?.message} {...register('phone')} />
        <Field label="Adresse e-mail" type="email" autoComplete="off" error={errors.email?.message} {...register('email')} />
      </div>

      <Field label="Adresse de facturation" error={errors.billingAddress?.message} {...register('billingAddress')} />
      <Field
        label="Adresse du chantier"
        hint="À remplir seulement si elle diffère de l’adresse de facturation."
        error={errors.siteAddress?.message}
        {...register('siteAddress')}
      />

      {isCompany && (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="NIF" hint="Facultatif" error={errors.nif?.message} {...register('nif')} />
          <Field label="STAT" hint="Facultatif" error={errors.stat?.message} {...register('stat')} />
        </div>
      )}
    </form>
  )
}