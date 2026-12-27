import { Link } from 'react-router-dom'
import { DataTable, MoneyCell, QtyCell, type Column } from '../../components/data'
import { Alert, Panel } from '../../components/ui'
import { aggregateMaterials, type TakeoffRow } from '../../lib/metre'
import type { MaterialRow } from '../../types/catalog'
import type { MetreLine } from '../../types/metre'
import type { WorkItem } from '../../types/works'
import { PriceStateStamp } from '../materials/PriceStateStamp'

interface MaterialsTakeoffProps {
  lines: readonly MetreLine[]
  items: ReadonlyMap<string, WorkItem>
  materials: ReadonlyMap<string, MaterialRow>
}

const COLUMNS: Column<TakeoffRow>[] = [
  {
    key: 'material',
    header: 'Matériau',
    primary: true,
    cell: (r) => (
      <Link to={`/catalogue/${r.material.id}`} className="font-semibold hover:underline">
        {r.material.name}
      </Link>
    ),
  },
  { key: 'need', header: 'Nécessaire', align: 'right', cell: (r) => <QtyCell value={r.quantityUse} unit={r.material.useUnit} /> },
  { key: 'buy', header: 'À acheter', align: 'right', cell: (r) => <QtyCell value={r.quantityPurchase} unit={r.material.purchaseUnit} /> },
  {
    key: 'cost',
    header: 'Coût estimé',
    align: 'right',
    cell: (r) =>
      r.cost !== undefined ? (
        <span className="flex flex-wrap items-center justify-end gap-2">
          {r.priceState === 'ancien' && <PriceStateStamp state="ancien" ageDays={r.ageDays} />}
          <MoneyCell value={r.cost} strong />
        </span>
      ) : (
        <span className="text-sm text-brique">{r.issue}</span>
      ),
  },
]

/** Quantitatif provisoire tant que des lignes de métré ne sont pas validées. */
export function MaterialsTakeoff({ lines, items, materials }: MaterialsTakeoffProps) {
  const included = lines.filter((l) => l.status !== 'rejetee')
  const provisional = included.filter((l) => l.status !== 'validee').length
  const takeoff = aggregateMaterials(
    included.map((l) => ({ workItemId: l.workItemId, value: l.result.value })),
    items,
    materials,
  )

  return (
    <Panel as="section" cote>
      <div className="p-5 pb-3">
        <h2 className="text-xl">Quantitatif des matériaux</h2>
        <p className="mt-1 text-sm text-doux">Déduit des lignes de métré et des recettes. Les lignes rejetées sont ignorées.</p>
      </div>

      <div className="px-5">
        {provisional > 0 && (
          <Alert>
            Quantitatif provisoire : {provisional} {provisional > 1 ? 'lignes de métré ne sont pas validées' : 'ligne de métré n’est pas validée'}.
          </Alert>
        )}
        {takeoff.rows.length > 0 && !takeoff.complete && <Alert tone="erreur">Un matériau n’a pas de prix en vigueur : le coût est incomplet.</Alert>}
      </div>

      {takeoff.rows.length === 0 ? (
        <p className="p-5 pt-0 text-sm text-doux">Aucune recette ne produit de matériaux pour ces lignes. Créez les recettes dans Catalogue, Ouvrages.</p>
      ) : (
        <>
          <DataTable caption="Quantitatif des matériaux" rows={takeoff.rows} columns={COLUMNS} getRowKey={(r) => r.material.id} />
          <div className="flex flex-wrap items-baseline justify-between gap-2 border-t border-encre px-5 py-4">
            <span className="font-semibold">Coût estimé des matériaux</span>
            <span className="text-right">
              <MoneyCell value={takeoff.total} strong />
              {!takeoff.complete && <span className="block text-xs text-brique">Incomplet</span>}
            </span>
          </div>
        </>
      )}
      <p className="px-5 pb-4 text-xs text-doux">
        Estimation de métré. Les dimensionnements structurels et les choix techniques sensibles doivent être validés par des professionnels qualifiés.
      </p>
    </Panel>
  )
}