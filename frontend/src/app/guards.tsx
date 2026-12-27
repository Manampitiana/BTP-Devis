import type { ReactNode } from 'react'
import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../contexts/AuthContext'
import AuthLoading from '../components/AuthLoading'
import { homePath, type Action, type Resource } from '../lib/permissions'
import AccessDeniedPage from '../pages/AccessDeniedPage'

/** Laisse passer seulement un utilisateur connecté ; sinon renvoie à la connexion en retenant la page demandée. */
export function RequireAuth() {
  const { user, loading } = useAuth()
  const location = useLocation()
  if (loading) {
    return <AuthLoading />
  }
  if (!user) return <Navigate to="/connexion" replace state={{ from: location.pathname + location.search }} />
  // Compte créé avec un mot de passe provisoire : rien d'autre n'est accessible avant de l'avoir changé.
  if (user.mustChangePassword && location.pathname !== '/mot-de-passe') return <Navigate to="/mot-de-passe" replace />
  return <Outlet />
}

interface PermissionProps {
  resource: Resource
  action?: Action
}

/** Route parente : affiche les routes enfants si le profil a le droit, sinon « Accès refusé ». */
export function RequirePermission({ resource, action = 'consulter' }: PermissionProps) {
  const { can } = useAuth()
  return can(action, resource) ? <Outlet /> : <AccessDeniedPage />
}

/** Page feuille protégée : `<Guarded resource="metre"><MetrePage /></Guarded>`. */
export function Guarded({ resource, action = 'consulter', children }: PermissionProps & { children: ReactNode }) {
  const { can } = useAuth()
  return can(action, resource) ? <>{children}</> : <AccessDeniedPage />
}

/** Accueil : le tableau de bord pour qui peut lire les rapports, sinon la première page autorisée du profil. */
export function HomeRoute({ children }: { children: ReactNode }) {
  const { user, can } = useAuth()
  if (!user) return null
  if (can('consulter', 'reports')) return <>{children}</>
  return <Navigate to={homePath(user.role)} replace />
}