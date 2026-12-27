import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Plus } from 'lucide-react'
import { DataTable, type Column } from '../components/data'
import { PageHeader } from '../components/layout'
import { Alert, Button, Field, Panel, Select, Stamp, StatusStamp, type SelectOption } from '../components/ui'
import { MaterialFormModal } from '../features/materials/MaterialFormModal'
import { CatalogTabs } from '../features/works/CatalogTabs'
import { PriceStateStamp } from '../features/materials/PriceStateStamp'
import { CATEGORY_OPTIONS } from '../features/materials/schema'
import { useAsyncData } from '../hooks/useAsyncData'
import { formatAr } from '../lib/money'
import { currentPrice, priceState, STALE_AFTER_DAYS, type PriceState } from '../lib/pricing'
import { UNITS } from '../lib/units'
import { materialsService } from '../services/catalog'
import type { Material, PriceEntry } from '../types/catalog'

interface Row {
  material: Material
  current?: PriceEntry
  state: PriceState
  ageDays?: number
}

const CATEGORY_FILTER: readonly SelectOption[] = [{ value: 'all', label: 'Toutes les catégories' }, ...CATEGORY_OPTIONS]
const PRICE_FILTER: readonly SelectOption[] = [
  { value: 'all', label: 'Tous les prix' },
  { value: 'alert', label: 'Prix à vérifier' },
]

const COLUMNS: Column<Row>[] = [
  {
    key: 'name',
    header: 'Matériau',
    primary: true,
    cell: ({ material: m }) => (
      <>
        <Link to={`/catalogue/${m.id}`} className="font-semibold hover:underline">
          {m.name}
        </Link>
        <span className="num block text-xs font-normal text-doux">
          {m.reference}
          {m.brand ? `, ${m.brand}` : ''}
        </span>
      </>
    ),
  },
  { key: 'category', header: 'Catégorie', cell: ({ material: m }) => m.category },
  {
    key: 'unit',
    header: 'Unité',
    cell: ({ material: m }) => (
      <span className="num whitespace-nowrap text-sm">
        {UNITS[m.purchaseUnit].symbol}
        {m.purchaseUnit !== m.useUnit ? ` → ${UNITS[m.useUnit].symbol}` : ''}
      </span>
    ),
  },
  {
    key: 'price',
    header: 'Prix actuel',
    align: 'right',
    cell: ({ current, material: m }) =>
      current ? (
        <span className="num whitespace-nowrap">
          {formatAr(current.price)}
          <span className="text-doux"> / {UNITS[m.purchaseUnit].symbol}</span>
        </span>
      ) : (
        <span className="text-doux">—</span>
      ),
  },
  { key: 'state', header: 'État du prix', cell: (r) => <PriceStateStamp state={r.state} ageDays={r.ageDays} /> },
  {
    key: 'status',
    header: 'Statut',
    cell: ({ material: m }) => (
      <span className="flex flex-wrap gap-1">
        {m.status !== 'actif' && <StatusStamp domain="materiau" status={m.status} />}
        {m.isDemo && <Stamp>Démonstration</Stamp>}
      </span>
    ),
  },
]

export default function CatalogPage() {
  const navigate = useNavigate()
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('all')
  const [priceFilter, setPriceFilter] = useState('all')
  const [showInactive, setShowInactive] = useState(false)
  const [createOpen, setCreateOpen] = useState(false)

  const { data, error, reload } = useAsyncData(
    () =>
      materialsService.list({
        search,
        category: category === 'all' ? undefined : category,
        includeInactive: showInactive,
      }),
    [search, category, showInactive],
  )

  const all: Row[] | undefined = data?.map(({ material, prices }) => {
    const current = currentPrice(prices)
    return { material, current, ...priceState(current) }
  })
  const alertCount = all?.filter((r) => r.state !== 'ok' && r.material.status === 'actif').length ?? 0
  const rows = priceFilter === 'alert' ? all?.filter((r) => r.state !== 'ok') : all

  return (
    <>
      <PageHeader
        title="Catalogue"
        actionsRequire={{ action: 'creer', resource: 'catalog' }}
        description="Matériaux, unités et prix datés. Les prix sont saisis localement, avec leur source."
        actions={
          <Button onClick={() => setCreateOpen(true)}>
            <Plus size={16} aria-hidden /> Nouveau matériau
          </Button>
        }
      />

      <CatalogTabs />

      {alertCount > 0 && priceFilter === 'all' && (
        <Alert
          action={
            <Button variant="secondary" onClick={() => setPriceFilter('alert')}>
              Voir
            </Button>
          }
        >
          {alertCount} {alertCount > 1 ? 'matériaux ont' : 'matériau a'} un prix de plus de {STALE_AFTER_DAYS} jours ou
          manquant.
        </Alert>
      )}

      <div className="mb-4 grid gap-4 md:grid-cols-[1fr_14rem_12rem]">
        <Field
          label="Rechercher"
          type="search"
          placeholder="Nom, référence ou marque"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <Select label="Catégorie" value={category} onValueChange={setCategory} options={CATEGORY_FILTER} />
        <Select label="Prix" value={priceFilter} onValueChange={setPriceFilter} options={PRICE_FILTER} />
      </div>

      <label className="mb-4 flex min-h-touch items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={showInactive}
          onChange={(e) => setShowInactive(e.target.checked)}
          className="h-4 w-4 accent-chantier"
        />
        Afficher les matériaux inactifs
      </label>

      <Panel cote className="min-h-32">
        {error ? (
          <div className="p-6">
            <p className="text-sm font-medium text-brique">La liste n’a pas pu être chargée : {error}</p>
            <Button variant="secondary" className="mt-3" onClick={reload}>
              Réessayer
            </Button>
          </div>
        ) : !rows ? (
          <p className="p-6 text-sm text-doux">Chargement du catalogue…</p>
        ) : (
          <>
            <p className="border-b border-trait px-4 py-2 text-xs text-doux">
              {rows.length} {rows.length > 1 ? 'matériaux' : 'matériau'}
            </p>
            <DataTable
              caption="Catalogue des matériaux"
              rows={rows}
              columns={COLUMNS}
              getRowKey={(r) => r.material.id}
              empty={
                search || category !== 'all' || priceFilter !== 'all'
                  ? 'Aucun matériau ne correspond à ces critères.'
                  : 'Aucun matériau pour le moment. Créez le premier avec « Nouveau matériau ».'
              }
            />
          </>
        )}
      </Panel>

      <MaterialFormModal open={createOpen} onOpenChange={setCreateOpen} onSaved={(m) => navigate(`/catalogue/${m.id}`)} />
    </>
  )
}