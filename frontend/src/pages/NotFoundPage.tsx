import { Link } from 'react-router-dom'

export default function NotFoundPage() {
  return (
    <main className="grid min-h-dvh place-items-center px-4">
      <div className="max-w-sm">
        <h1>Page introuvable</h1>
        <p className="mt-2 text-doux">L’adresse saisie ne correspond à aucune page de l’application.</p>
        <Link to="/" className="btn-primary mt-6">
          Retour au tableau de bord
        </Link>
      </div>
    </main>
  )
}