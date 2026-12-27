import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Plus } from 'lucide-react'
import { DataTable, MoneyCell, type Column } from '../components/data'
import { PageHeader } from '../components/layout'
import { Button, Field, Notice, Panel, Select, Stamp, StatusStamp, type SelectOption } from '../components/ui'
import { CatalogTabs } from '../features/works/CatalogTabs'
import { LotsModal } from '../features/works/LotsModal'
import { PHASE_LABEL } from '../features/works/schema'
import { WorkItemFormModal } from '../features/works/WorkItemFormModal'
import { useAsyncData } from '../hooks/useAsyncData'
import { useNotice } from '../hooks/useNotice'
import { computeRecipeCost } from '../lib/recipes'
import { UNITS } from '../lib/units'
import { materialsService } from '../services/catalog'
import { worksService } from '../services/works'
import type { WorkItem } from '../types/works'

export default function WorksPage() {
  const navigate = useNavigate()
  const [search, setSearch] = useState('')
  const [lot, setLot] = useState('all')
  const [showInactive, setShowInactive] = useState(false)
  const [createOpen, setCreateOpen] = useState(false)
  const [lotsOpen, setLotsOpen] = useState(false)
  const { message, show } = useNotice()

  const cats = useAsyncData(() => worksService.listCategories(), [])
  const items = useAsyncData(
    () => worksService.listItems({ search, categoryId: lot === 'all' ? undefined : lot, includeInactive: showInactive }),
    [search, lot, showInactive],
  )
  const mats = useAsyncData(() => materialsService.list({ includeInactive: true }), [])

  const materialMap = new Map((mats.data ?? []).map((r) => [r.material.id, r]))
  const categories = cats.data ?? []
  const lotOptions: SelectOption[] = [{ value: 'all', label: 'Tous les lots' }, ...categories.map((c) => ({ value: c.id, label: `${c.code}, ${c.name}` }))]

  const columns: Column<WorkItem>[] = [
    {
      key: 'name',
      header: 'Ouvrage',
      primary: true,
      cell: (i) => (
        <>
          <Link to={`/catalogue/ouvrages/${i.id}`} className="font-semibold hover:underline">
            {i.name}
          </Link>
          <span className="num block text-xs font-normal text-doux">{i.code}</span>
        </>
      ),
    },
    { key: 'unit', header: 'Unité', cell: (i) => <span className="num">{UNITS[i.unit].symbol}</span> },
    {
      key: 'recipe',
      header: 'Recette',
      cell: (i) =>
        i.components.length === 0 ? <Stamp>Aucune recette</Stamp> : <StatusStamp domain="mesure" status={i.recipeStatus} />,
    },
    {
      key: 'cost',
      header: 'Matériaux / unité',
      align: 'right',
      cell: (i) => {
        if (i.components.length === 0) return <span className="text-doux">—</span>
        const cost = computeRecipeCost(i.components, materialMap)
        return (
          <span className="flex flex-wrap items-center justify-end gap-2">
            {!cost.complete && <Stamp tone="verif">Incomplet</Stamp>}
            <MoneyCell value={cost.total} />
          </span>
        )
      },
    },
    {
      key: 'status',
      header: 'Statut',
      cell: (i) => (
        <span className="flex flex-wrap gap-1">
          {!i.active && <Stamp>Inactif</Stamp>}
          {i.isDemo && <Stamp>Démonstration</Stamp>}
        </span>
      ),
    },
  ]

  const rows = items.data
  const activeCategories = categories.filter((c) => c.active || showInactive)
  const groups = activeCategories
    .map((c) => ({ category: c, rows: (rows ?? []).filter((i) => i.categoryId === c.id) }))
    .filter((g) => g.rows.length > 0)

  return (
    <>
      <PageHeader
        title="Catalogue"
        actionsRequire={{ action: 'creer', resource: 'catalog' }}
        description="Ouvrages par lot, avec leur méthode de métré et leur recette de matériaux."
        actions={
          <>
            <Button onClick={() => setCreateOpen(true)}>
              <Plus size={16} aria-hidden /> Nouvel ouvrage
            </Button>
            <Button variant="secondary" onClick={() => setLotsOpen(true)}>
              Gérer les lots
            </Button>
          </>
        }
      />
      <CatalogTabs />

      {message && <Notice>{message}</Notice>}

      <div className="mb-4 grid gap-4 md:grid-cols-[1fr_16rem]">
        <Field label="Rechercher" type="search" placeholder="Désignation ou code" value={search} onChange={(e) => setSearch(e.target.value)} />
        <Select label="Lot" value={lot} onValueChange={setLot} options={lotOptions} />
      </div>

      <label className="mb-4 flex min-h-touch items-center gap-2 text-sm">
        <input type="checkbox" checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} className="h-4 w-4 accent-chantier" />
        Afficher les éléments inactifs
      </label>

      {items.error ? (
        <Panel className="p-6">
          <p className="text-sm font-medium text-brique">La liste n’a pas pu être chargée : {items.error}</p>
          <Button variant="secondary" className="mt-3" onClick={items.reload}>
            Réessayer
          </Button>
        </Panel>
      ) : !rows ? (
        <Panel className="p-6">
          <p className="text-sm text-doux">Chargement des ouvrages…</p>
        </Panel>
      ) : groups.length === 0 ? (
        <Panel className="p-6">
          <p className="text-sm text-doux">
            {search || lot !== 'all' ? 'Aucun ouvrage ne correspond à ces critères.' : 'Aucun ouvrage pour le moment. Créez le premier avec « Nouvel ouvrage ».'}
          </p>
        </Panel>
      ) : (
        <div className="space-y-6">
          {groups.map(({ category, rows: groupRows }) => (
            <Panel as="section" cote key={category.id}>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-trait px-4 py-3">
                <h2 className="text-xl">
                  <span className="num mr-2 text-sm text-doux">{category.code}</span>
                  {category.name}
                </h2>
                <Stamp>{PHASE_LABEL[category.phase]}</Stamp>
              </div>
              <DataTable caption={`Ouvrages du lot ${category.name}`} rows={groupRows} columns={columns} getRowKey={(i) => i.id} />
            </Panel>
          ))}
        </div>
      )}

      <WorkItemFormModal
        open={createOpen}
        onOpenChange={setCreateOpen}
        categories={categories}
        onSaved={(i) => navigate(`/catalogue/ouvrages/${i.id}`)}
      />

      <LotsModal
        open={lotsOpen}
        onOpenChange={setLotsOpen}
        categories={categories}
        onChanged={(m) => {
          show(m)
          cats.reload()
          items.reload()
        }}
      />
    </>
  )
}