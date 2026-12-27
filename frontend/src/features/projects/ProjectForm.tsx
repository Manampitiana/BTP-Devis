import { Link } from 'react-router-dom'
import { Controller, useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Field, Select, Textarea, type SelectOption } from '../../components/ui'
import type { Client } from '../../types/client'
import { EMPTY_PROJECT_FORM, PROJECT_TYPE_OPTIONS, projectFormSchema, type ProjectFormValues } from './schema'

interface ProjectFormProps {
  id: string
  clients: readonly Client[]
  defaultValues?: Partial<ProjectFormValues>
  onSubmit: (values: ProjectFormValues) => void | Promise<void>
}

export function ProjectForm({ id, clients, defaultValues, onSubmit }: ProjectFormProps) {
  const {
    register,
    control,
    handleSubmit,
    formState: { errors },
  } = useForm<ProjectFormValues>({
    resolver: zodResolver(projectFormSchema),
    defaultValues: { ...EMPTY_PROJECT_FORM, ...defaultValues },
  })

  const clientOptions: SelectOption[] = clients.map((c) => ({ value: c.id, label: c.name }))

  return (
    <form id={id} onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
      <Field label="Nom du projet" error={errors.name?.message} {...register('name')} />

      <div className="grid gap-4 sm:grid-cols-2">
        <Controller
          control={control}
          name="type"
          render={({ field }) => (
            <Select label="Type de projet" value={field.value} onValueChange={field.onChange} options={PROJECT_TYPE_OPTIONS} />
          )}
        />
        <div>
          <Controller
            control={control}
            name="clientId"
            render={({ field }) => (
              <Select
                label="Client"
                value={field.value}
                onValueChange={field.onChange}
                options={clientOptions}
                placeholder="Choisir un client"
                error={errors.clientId?.message}
              />
            )}
          />
          {clients.length === 0 && (
            <p className="field-hint">
              Aucun client disponible.{' '}
              <Link to="/clients" className="underline">
                Créez-en un d’abord
              </Link>
              .
            </p>
          )}
        </div>
      </div>

      <Field label="Adresse du chantier" error={errors.siteAddress?.message} {...register('siteAddress')} />
      <Textarea label="Description" error={errors.description?.message} {...register('description')} />

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Surface" suffix="m²" numeric error={errors.surfaceM2?.message} {...register('surfaceM2')} />
        <Field label="Nombre de niveaux" inputMode="numeric" error={errors.levels?.message} {...register('levels')} />
        <Field label="Début prévu" type="date" error={errors.plannedStart?.message} {...register('plannedStart')} />
        <Field label="Fin prévue" type="date" error={errors.plannedEnd?.message} {...register('plannedEnd')} />
      </div>

      <Field
        label="Responsable"
        hint="La liste des utilisateurs sera proposée quand le module Paramètres sera disponible."
        error={errors.manager?.message}
        {...register('manager')}
      />
    </form>
  )
}