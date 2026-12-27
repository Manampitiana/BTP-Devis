import type { ReactNode } from 'react'
import { cn } from '../../lib/cn'

export interface Column<T> {
  key: string
  header: string
  cell: (row: T) => ReactNode
  align?: 'left' | 'right'
  /** Colonne servant de titre à la carte sur mobile. */
  primary?: boolean
}

interface DataTableProps<T> {
  /** Décrit le tableau pour les lecteurs d'écran. */
  caption: string
  rows: readonly T[]
  columns: readonly Column<T>[]
  getRowKey: (row: T) => string
  empty?: ReactNode
}

/**
 * Tableau sur ordinateur et tablette, cartes empilées sur mobile :
 * on ne rétrécit pas un tableau, on le recompose pour l'écran du chantier.
 */
export function DataTable<T>({ caption, rows, columns, getRowKey, empty = 'Aucune donnée.' }: DataTableProps<T>) {
  if (rows.length === 0) return <p className="p-6 text-sm text-doux">{empty}</p>

  const primary = columns.find((c) => c.primary) ?? columns[0]
  const others = columns.filter((c) => c !== primary)

  return (
    <>
      <div className="hidden overflow-x-auto md:block">
        <table className="table-base">
          <caption className="sr-only">{caption}</caption>
          <thead>
            <tr>
              {columns.map((c) => (
                <th key={c.key} scope="col" className={cn(c.align === 'right' && 'text-right')}>
                  {c.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={getRowKey(row)}>
                {columns.map((c) => (
                  <td key={c.key} className={cn(c.align === 'right' && 'text-right')}>
                    {c.cell(row)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ul className="divide-y divide-trait md:hidden" aria-label={caption}>
        {rows.map((row) => (
          <li key={getRowKey(row)} className="p-4">
            <div className="font-semibold">{primary.cell(row)}</div>
            <dl className="mt-2 space-y-1">
              {others.map((c) => (
                <div key={c.key} className="flex items-baseline justify-between gap-4 text-sm">
                  <dt className="text-doux">{c.header}</dt>
                  <dd>{c.cell(row)}</dd>
                </div>
              ))}
            </dl>
          </li>
        ))}
      </ul>
    </>
  )
}