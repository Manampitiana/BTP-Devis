import type { ReactNode } from 'react'

/** Ligne libellé / valeur d'une fiche. Une valeur absente s'affiche « Non renseigné ». */
export function DetailRow({ label, children }: { label: string; children?: ReactNode }) {
  return (
    <div className="grid gap-1 py-2 sm:grid-cols-3 sm:gap-4">
      <dt className="text-sm text-doux">{label}</dt>
      <dd className="sm:col-span-2">{children ?? <span className="text-doux">Non renseigné</span>}</dd>
    </div>
  )
}