import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Link } from 'react-router-dom'
import { Button, Field, Panel } from '../components/ui'
import { api } from '../services/api/httpClient'

const schema = z.object({ email: z.string().trim().min(1, 'Saisissez votre adresse e-mail').email('Adresse e-mail invalide') })
type FormValues = z.infer<typeof schema>

/** Demande d'un lien de réinitialisation. La réponse est la même, que le compte existe ou non. */
export default function ForgotPasswordPage() {
  const [sent, setSent] = useState<string>()
  const [error, setError] = useState<string>()
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({ resolver: zodResolver(schema) })

  async function onSubmit(values: FormValues) {
    setError(undefined)
    try {
      const res = await api.post<{ message: string }>('/auth/forgot-password', values, { auth: false })
      setSent(res.message)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'La demande a échoué. Réessayez.')
    }
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-[26rem] items-center px-4 py-8">
      <Panel cote className="w-full p-6 md:p-8">
        <h1>Mot de passe oublié</h1>
        {sent ? (
          <p role="status" className="mt-4 text-sm">
            {sent}
          </p>
        ) : (
          <form onSubmit={handleSubmit(onSubmit)} noValidate className="mt-6 space-y-4">
            <Field label="Adresse e-mail" type="email" autoComplete="username" error={errors.email?.message} {...register('email')} />
            {error && (
              <p role="alert" className="field-error">
                {error}
              </p>
            )}
            <Button type="submit" loading={isSubmitting} className="w-full">
              Recevoir un lien
            </Button>
          </form>
        )}
        <p className="mt-4 text-center text-sm">
          <Link to="/connexion" className="underline">
            Retour à la connexion
          </Link>
        </p>
      </Panel>
    </main>
  )
}