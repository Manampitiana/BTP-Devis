import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { Button, Field, Panel, Stamp } from '../components/ui'
import { useAuth } from '../contexts/AuthContext'
import { homePath, ROLE_LABEL } from '../lib/permissions'
import { isApiMode } from '../services/api/httpClient'
import { DEMO_PASSWORD, demoAccounts } from '../services/auth'

const schema = z.object({
  email: z.string().min(1, 'Saisissez votre adresse e-mail').email('Adresse e-mail invalide'),
  password: z.string().min(1, 'Saisissez votre mot de passe'),
})
type FormValues = z.infer<typeof schema>

/** Connexion : service simulé, ou serveur Laravel (Sanctum) quand VITE_API_URL est renseignée. */
// Comptes de démonstration : toujours avec le service simulé ; avec le serveur, seulement en développement local.
// VITE_HIDE_DEMO=1 (dans .env.local) masque aussi le panneau en développement : utile pour travailler avec de vraies données.
const HIDE_DEMO = (import.meta.env as { VITE_HIDE_DEMO?: string }).VITE_HIDE_DEMO === '1'
const SHOW_DEMO = (!isApiMode || import.meta.env.DEV) && !HIDE_DEMO

export default function LoginPage() {
  const { user, login } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [error, setError] = useState<string>()
  const from = (location.state as { from?: string } | null)?.from

  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({ resolver: zodResolver(schema) })

  if (user) return <Navigate to={from ?? homePath(user.role)} replace />

  async function onSubmit(values: FormValues) {
    setError(undefined)
    try {
      const u = await login(values.email, values.password)
      navigate(from ?? homePath(u.role), { replace: true })
    } catch (e) {
      setError(e instanceof Error ? e.message : 'La connexion a échoué. Réessayez.')
    }
  }

  return (
    // Sans le panneau de démonstration, le formulaire est seul : on le centre au lieu de garder deux colonnes.
    <main
      className={
        SHOW_DEMO
          ? 'mx-auto grid min-h-dvh max-w-4xl gap-6 px-4 py-8 md:grid-cols-[22rem_1fr] md:items-start md:py-16'
          : 'mx-auto flex min-h-dvh max-w-[26rem] items-center px-4 py-8'
      }
    >
      <Panel cote className="w-full p-6 md:p-8">
        <p className="font-display text-xl font-extrabold" style={{ fontStretch: '85%' }}>
          BTP Devis
        </p>
        <h1 className="mt-6">Connexion</h1>
        <p className="mt-2 text-sm text-doux">Accédez à vos devis et à vos chantiers.</p>

        <form onSubmit={handleSubmit(onSubmit)} noValidate className="mt-6 space-y-4">
          <Field label="Adresse e-mail" type="email" autoComplete="username" error={errors.email?.message} {...register('email')} />
          <Field label="Mot de passe" type="password" autoComplete="current-password" error={errors.password?.message} {...register('password')} />
          {error && (
            <p role="alert" className="field-error">
              {error}
            </p>
          )}
          <Button type="submit" loading={isSubmitting} className="w-full">
            Se connecter
          </Button>
          {isApiMode && (
            <p className="text-center text-sm">
              <Link to="/mot-de-passe-oublie" className="underline">
                Mot de passe oublié ?
              </Link>
            </p>
          )}
        </form>
      </Panel>

      {SHOW_DEMO && (
      <Panel className="p-6">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-xl">Comptes de démonstration</h2>
          <Stamp>Démonstration</Stamp>
        </div>
        <p className="mt-2 text-sm text-doux">
          Chaque profil voit une interface différente. Mot de passe commun : <span className="num font-semibold">{DEMO_PASSWORD}</span>. {isApiMode ? 'Ces comptes existent si la base a été remplie avec « php artisan db:seed » (développement local).' : 'Ces comptes disparaîtront avec le vrai serveur.'}
        </p>
        <ul className="mt-3 divide-y divide-trait">
          {demoAccounts().map((a) => (
            <li key={a.email} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <div>
                <p className="text-sm font-semibold">{ROLE_LABEL[a.role]}</p>
                <p className="num text-xs text-doux">{a.email}</p>
              </div>
              <Button
                variant="quiet"
                onClick={() => {
                  setValue('email', a.email)
                  setValue('password', DEMO_PASSWORD)
                }}
              >
                Utiliser
              </Button>
            </li>
          ))}
        </ul>
      </Panel>
      )}
    </main>
  )
}