import { useState } from 'react'
import { Controller, useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Button, Field, Modal, Select } from '../../components/ui'
import { useAsyncData } from '../../hooks/useAsyncData'
import { ROLE_LABEL, ROLES } from '../../lib/permissions'
import { authService } from '../../services/auth'
import { clientsService } from '../../services/clients'
import { isApiMode } from '../../services/api/httpClient'
import type { CreatedUser, User } from '../../types/auth'

const schema = z
  .object({
    name: z.string().trim().min(2, 'Saisissez le nom'),
    email: z.string().trim().min(1, 'Saisissez l’adresse e-mail').email('Adresse e-mail invalide'),
    role: z.enum(['admin', 'responsable', 'metreur', 'commercial', 'comptable', 'magasinier', 'client']),
    clientId: z.string().optional(),
  })
  .refine((v) => v.role !== 'client' || Boolean(v.clientId), { message: 'Choisissez le client rattaché à ce compte', path: ['clientId'] })
type Values = z.infer<typeof schema>

const FORM_ID = 'user-form'
const ROLE_OPTIONS = ROLES.map((r) => ({ value: r, label: ROLE_LABEL[r] }))

function UserForm({ user, clients, onSubmit }: { user?: User; clients: ReadonlyArray<{ id: string; name: string }>; onSubmit: (v: Values) => void | Promise<void> }) {
  const {
    register,
    control,
    handleSubmit,
    formState: { errors },
  } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { name: user?.name ?? '', email: user?.email ?? '', role: user?.role ?? 'metreur', clientId: user?.clientId ?? '' },
  })
  const role = useWatch({ control, name: 'role' })

  return (
    <form id={FORM_ID} onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
      <Field label="Nom complet" error={errors.name?.message} {...register('name')} />
      <Field label="Adresse e-mail" type="email" error={errors.email?.message} {...register('email')} />
      <Controller
        control={control}
        name="role"
        render={({ field }) => (
          <Select label="Profil" value={field.value} onValueChange={field.onChange} options={ROLE_OPTIONS} hint="Les droits de chaque profil figurent dans la matrice ci-dessous." />
        )}
      />
      {role === 'client' && (
        <Controller
          control={control}
          name="clientId"
          render={({ field }) => (
            <Select
              label="Client rattaché"
              value={field.value ?? ''}
              onValueChange={field.onChange}
              options={clients.map((c) => ({ value: c.id, label: c.name }))}
              placeholder="Choisir un client"
              error={errors.clientId?.message}
              hint="Ce compte ne verra que les projets, devis et factures de ce client."
            />
          )}
        />
      )}
    </form>
  )
}

interface UserFormModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Absent : invitation. Présent : modification. */
  user?: User
  onSaved: (user: CreatedUser) => void
}

export function UserFormModal({ open, onOpenChange, user, onSaved }: UserFormModalProps) {
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string>()
  const clients = useAsyncData(() => clientsService.listAllForAdmin(), [])

  async function handleSubmit(v: Values) {
    setSaving(true)
    setError(undefined)
    try {
      const input = { name: v.name, email: v.email, role: v.role, clientId: v.role === 'client' ? v.clientId : undefined }
      const saved = user ? await authService.updateUser(user.id, input) : await authService.createUser(input)
      onSaved(saved)
      onOpenChange(false)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Le compte n’a pas pu être enregistré.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title={user ? 'Modifier le compte' : 'Inviter un utilisateur'}
      description={
        user
          ? undefined
          : isApiMode
            ? 'Un mot de passe provisoire sera affiché une seule fois ; la personne devra le changer à sa première connexion.'
            : 'L’invitation est simulée : le compte est créé avec le mot de passe de démonstration.'
      }
      footer={
        <>
          <Button variant="quiet" onClick={() => onOpenChange(false)}>
            Annuler
          </Button>
          <Button type="submit" form={FORM_ID} loading={saving} disabled={!clients.data}>
            Enregistrer
          </Button>
        </>
      }
    >
      {clients.data ? <UserForm user={user} clients={clients.data} onSubmit={handleSubmit} /> : <p className="text-sm text-doux">Chargement…</p>}
      {error && (
        <p role="alert" className="field-error mt-3">
          {error}
        </p>
      )}
    </Modal>
  )
}