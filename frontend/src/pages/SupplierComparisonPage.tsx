import { useState } from 'react'
import { Link } from 'react-router-dom'
import { DataTable, MoneyCell, type Column } from '../components/data'
import { PageHeader } from '../components/layout'
import { Alert, Button, Field, Panel, Select, Stamp, type SelectOption } from '../components/ui'
import { PriceStateStamp } from '../features/materials/PriceStateStamp'
import { CATEGORY_OPTIONS } from '../features/materials/schema'
import { CatalogTabs } from '../features/works/CatalogTabs'
import { useAsyncData } from '../hooks/useAsyncData'
import { todayIso } from '../lib/pricing'
import { compareMaterials, type ComparisonRow } from '../lib/suppliers'
import { UNITS } from '../lib/units'
import { materialsService } from '../services/catalog'
import { suppliersService } from '../services/suppliers'

const pct = (n: number) => `${String(n).replace('.', ',')} %`

/** Comparatif de prix par matériau, unité, zone et date (cahier des charges, 5.10). */
export default function SupplierComparisonPage() {
  const suppliers = useAsyncData(() => suppliersService.list(), [])
  const materials = useAsyncData(() => materialsService.list(), [])
  const [asOf, setAsOf] = useState(todayIso())
  const [region, setRegion] = useState('all')
  const [category, setCategory] = useState('all')

  const failed = suppliers.error ?? materials.error
  if (failed) {
    return (
      <Panel className="p-6">
        <p className="text-sm font-medium text-brique">Le comparatif n’a pas pu être chargé : {failed}</p>
        <Button
          variant="secondary"
          className="mt-3"
          onClick={() => {
            suppliers.reload()
            materials.reload()
          }}
        >
          Réessayer
        </Button>
      </Panel>
    )
  }

  const regions = [...new Set((suppliers.data ?? []).flatMap((s) => (s.region ? [s.region] : [])))].sort((a, b) => a.localeCompare(b, 'fr'))
  const regionOptions: SelectOption[] = [{ value: 'all', label: 'Toutes les zones' }, ...regions.map((r) => ({ value: r, label: r }))]
  const categoryOptions: SelectOption[] = [{ value: 'all', label: 'Toutes les catégories' }, ...CATEGORY_OPTIONS]

  const shownSuppliers = (suppliers.data ?? []).filter((s) => region === 'all' || s.region === region)
  const shownMaterials = (materials.data ?? []).filter((r) => category === 'all' || r.material.category === category)
  const rows = compareMaterials(shownMaterials, shownSuppliers, asOf)

  const columns: Column<ComparisonRow>[] = [
    {
      key: 'material',
      header: 'Matériau',
      primary: true,
      cell: (r) => (
        <>
          <Link to={`/catalogue/${r.row.material.id}`} className="font-semibold hover:underline">
            {r.row.material.name}
          </Link>
          <span className="block text-xs font-normal text-doux">Prix par {UNITS[r.row.material.purchaseUnit].label.toLowerCase()}</span>
        </>
      ),
    },
    ...shownSuppliers.map((s) => ({
      key: s.id,
      header: s.name,
      align: 'right' as const,
      cell: (r: ComparisonRow) => {
        const c = r.cells.find((x) => x.supplierId === s.id)
        if (!c?.entry) return <span className="text-doux">—</span>
        return (
          <span className="flex flex-col items-end gap-1">
            <MoneyCell value={c.entry.price} strong={c.isBest && r.pricedCount > 1} />
            {c.isBest && r.pricedCount > 1 && <Stamp tone="ok">Meilleur prix</Stamp>}
            {!c.isBest && c.gapPct !== undefined && <span className="num text-xs text-doux">+{pct(c.gapPct)}</span>}
            {c.state === 'ancien' && <PriceStateStamp state="ancien" ageDays={c.ageDays} />}
          </span>
        )
      },
    })),
  ]

  return (
    <>
      <PageHeader title="Catalogue" description="Comparatif des prix par matériau, entre fournisseurs." />
      <CatalogTabs />

      <Panel cote className="mb-6 p-5">
        <div className="grid gap-4 md:grid-cols-3">
          <Field label="Prix en vigueur au" type="date" value={asOf} onChange={(e) => setAsOf(e.target.value)} />
          <Select label="Zone" value={region} onValueChange={setRegion} options={regionOptions} />
          <Select label="Catégorie" value={category} onValueChange={setCategory} options={categoryOptions} />
        </div>
        <p className="mt-3 text-xs text-doux">
          Pour chaque fournisseur, le prix pris en compte est son plus récent à la date choisie. Tous les prix d’un matériau sont dans la même unité d’achat : ils sont comparables.
        </p>
      </Panel>

      {shownSuppliers.length === 0 && suppliers.data && <Alert>Aucun fournisseur dans cette zone.</Alert>}

      <Panel cote className="min-h-32">
        {!suppliers.data || !materials.data ? (
          <p className="p-6 text-sm text-doux">Chargement du comparatif…</p>
        ) : (
          <DataTable
            caption="Comparatif des prix entre fournisseurs"
            rows={rows}
            columns={columns}
            getRowKey={(r) => r.row.material.id}
            empty="Aucun prix de fournisseur pour ces critères. Ajoutez des prix depuis la fiche d’un matériau."
          />
        )}
      </Panel>
    </>
  )
}