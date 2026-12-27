import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Link, useNavigate } from 'react-router-dom'
import { Button, Field, Panel } from '../components/ui'
import { useAuth } from '../contexts/AuthContext'
import { homePath } from '../lib/permissions'

// Mêmes règles que le serveur (au moins 10 caractères, une lettre, un chiffre, différent de l'ancien).
// Le serveur les applique de nouveau : ce formulaire ne fait que guider la saisie.
const schema = z
  .object({
    currentPassword: z.string().min(1, 'Saisissez votre mot de passe actuel'),
    newPassword: z
      .string()
      .min(10, 'Au moins 10 caractères')
      .regex(/\p{L}/u, 'Au moins une lettre')
      .regex(/\d/, 'Au moins un chiffre'),
    confirmation: z.string().min(1, 'Confirmez le nouveau mot de passe'),
  })
  .refine((v) => v.newPassword === v.confirmation, { path: ['confirmation'], message: 'Les deux mots de passe ne correspondent pas' })
  .refine((v) => v.newPassword !== v.currentPassword, { path: ['newPassword'], message: 'Le nouveau mot de passe doit être différent de l’ancien' })
type FormValues = z.infer<typeof schema>

/**
 * Changement de mot de passe. Obligatoire à la première connexion d'un compte créé avec un mot de passe
 * provisoire (le garde de route n'autorise alors que cette page) ; facultatif ensuite.
 */
export default function ChangePasswordPage() {
  const { user, changePassword, logout } = useAuth()
  const navigate = useNavigate()
  const [error, setError] = useState<string>()
  const forced = Boolean(user?.mustChangePassword)

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({ resolver: zodResolver(schema) })

  async function onSubmit(values: FormValues) {
    setError(undefined)
    try {
      const updated = await changePassword(values.currentPassword, values.newPassword)
      navigate(homePath(updated.role), { replace: true })
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Le mot de passe n’a pas pu être changé. Réessayez.')
    }
  }

  async function handleLogout() {
    await logout()
    navigate('/connexion', { replace: true })
  }

  return (
    <main className="mx-auto min-h-dvh max-w-md px-4 py-8 md:py-16">
      <Panel cote className="w-full p-6 md:p-8">
        <p className="font-display text-xl font-extrabold" style={{ fontStretch: '85%' }}>
          BTP Devis
        </p>
        <h1 className="mt-6">{forced ? 'Choisissez votre mot de passe' : 'Changer le mot de passe'}</h1>
        <p className="mt-2 text-sm text-doux">
          {forced
            ? 'Votre compte a été créé avec un mot de passe provisoire. Remplacez-le par un mot de passe que vous seul connaissez avant de continuer.'
            : 'Les autres appareils connectés à votre compte seront déconnectés.'}
        </p>

        <form onSubmit={handleSubmit(onSubmit)} noValidate className="mt-6 space-y-4">
          <Field
            label={forced ? 'Mot de passe provisoire' : 'Mot de passe actuel'}
            type="password"
            autoComplete="current-password"
            error={errors.currentPassword?.message}
            {...register('currentPassword')}
          />
          <Field
            label="Nouveau mot de passe"
            type="password"
            autoComplete="new-password"
            hint="Au moins 10 caractères, avec une lettre et un chiffre."
            error={errors.newPassword?.message}
            {...register('newPassword')}
          />
          <Field label="Confirmer le nouveau mot de passe" type="password" autoComplete="new-password" error={errors.confirmation?.message} {...register('confirmation')} />
          {error && (
            <p role="alert" className="field-error">
              {error}
            </p>
          )}
          <Button type="submit" loading={isSubmitting} className="w-full">
            Enregistrer le mot de passe
          </Button>
        </form>

        <div className="mt-4 text-sm">
          {forced ? (
            <button type="button" className="text-doux underline" onClick={handleLogout}>
              Se déconnecter
            </button>
          ) : (
            <Link to={user ? homePath(user.role) : '/'} className="text-doux underline">
              Annuler
            </Link>
          )}
        </div>
      </Panel>
    </main>
  )
}