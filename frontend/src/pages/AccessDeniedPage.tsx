import { Link } from 'react-router-dom'
import { Panel } from '../components/ui'
import { useAuth } from '../contexts/AuthContext'
import { homePath } from '../lib/permissions'

export default function AccessDeniedPage() {
  const { user } = useAuth()
  return (
    <Panel className="max-w-xl p-6">
      <h1 className="text-xl md:text-3xl">Accès refusé</h1>
      <p className="mt-2 text-sm text-doux">
        Votre profil n’a pas le droit de consulter cette page. Si vous pensez que c’est une erreur, demandez à un administrateur de revoir vos droits.
      </p>
      <Link to={user ? homePath(user.role) : '/connexion'} className="btn-primary mt-4">
        Retour à mon espace
      </Link>
    </Panel>
  )
}