import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Link } from 'react-router-dom'
import { Button, Field, Panel } from '../components/ui'
import { api } from '../services/api/httpClient'

// Mêmes règles que le serveur, qui les applique de nouveau.
const schema = z
  .object({
    newPassword: z.string().min(10, 'Au moins 10 caractères').regex(/\p{L}/u, 'Au moins une lettre').regex(/\d/, 'Au moins un chiffre'),
    confirmation: z.string().min(1, 'Confirmez le nouveau mot de passe'),
  })
  .refine((v) => v.newPassword === v.confirmation, { path: ['confirmation'], message: 'Les deux mots de passe ne correspondent pas' })
type FormValues = z.infer<typeof schema>

/** Choix d'un nouveau mot de passe à partir du lien reçu par e-mail (#token=…&email=…). */
export default function ResetPasswordPage() {
  const [{ token, email }] = useState(() => {
    const p = new URLSearchParams(window.location.hash.slice(1))
    return { token: p.get('token') ?? '', email: p.get('email') ?? '' }
  })
  const [done, setDone] = useState<string>()
  const [error, setError] = useState<string>()
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({ resolver: zodResolver(schema) })

  async function onSubmit(values: FormValues) {
    setError(undefined)
    try {
      const res = await api.post<{ message: string }>('/auth/reset-password', { email, token, newPassword: values.newPassword }, { auth: false })
      setDone(res.message)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Le mot de passe n’a pas pu être changé. Réessayez.')
    }
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-[26rem] items-center px-4 py-8">
      <Panel cote className="w-full p-6 md:p-8">
        <h1>Nouveau mot de passe</h1>
        {done ? (
          <p role="status" className="mt-4 text-sm">
            {done}
          </p>
        ) : !token || !email ? (
          <p role="alert" className="field-error mt-4">
            Ce lien est incomplet. Faites une nouvelle demande.
          </p>
        ) : (
          <form onSubmit={handleSubmit(onSubmit)} noValidate className="mt-6 space-y-4">
            <Field label="Nouveau mot de passe" type="password" autoComplete="new-password" error={errors.newPassword?.message} {...register('newPassword')} />
            <Field label="Confirmation" type="password" autoComplete="new-password" error={errors.confirmation?.message} {...register('confirmation')} />
            {error && (
              <p role="alert" className="field-error">
                {error}
              </p>
            )}
            <Button type="submit" loading={isSubmitting} className="w-full">
              Enregistrer
            </Button>
          </form>
        )}
        <p className="mt-4 flex justify-center gap-4 text-sm">
          <Link to="/connexion" className="underline">
            Se connecter
          </Link>
          <Link to="/mot-de-passe-oublie" className="underline">
            Nouveau lien
          </Link>
        </p>
      </Panel>
    </main>
  )
}