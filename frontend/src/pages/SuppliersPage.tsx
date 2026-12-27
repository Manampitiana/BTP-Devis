import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Plus } from 'lucide-react'
import { DataTable, type Column } from '../components/data'
import { PageHeader } from '../components/layout'
import { Button, Field, Panel, Stamp } from '../components/ui'
import { SupplierFormModal } from '../features/suppliers/SupplierFormModal'
import { CatalogTabs } from '../features/works/CatalogTabs'
import { useAsyncData } from '../hooks/useAsyncData'
import { suppliersService } from '../services/suppliers'
import type { Supplier } from '../types/supplier'
import { useAuth } from '../contexts/AuthContext'

const normalize = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

export default function SuppliersPage() {
  const navigate = useNavigate()
  const { can } = useAuth()
  const [search, setSearch] = useState('')
  const [showInactive, setShowInactive] = useState(false)
  const [createOpen, setCreateOpen] = useState(false)
  const { data, error, reload } = useAsyncData(() => suppliersService.list({ includeInactive: showInactive }), [showInactive])

  const needle = normalize(search.trim())
  const rows = (data ?? []).filter(
    (s) => !needle || [s.name, s.contactName, s.region, s.products].some((v) => v && normalize(v).includes(needle)),
  )

  const columns: Column<Supplier>[] = [
    {
      key: 'name',
      header: 'Fournisseur',
      primary: true,
      cell: (s) => (
        <>
          <Link to={`/catalogue/fournisseurs/${s.id}`} className="font-semibold hover:underline">
            {s.name}
          </Link>
          {s.contactName && <span className="block text-xs font-normal text-doux">{s.contactName}</span>}
        </>
      ),
    },
    { key: 'region', header: 'Région', cell: (s) => s.region ?? <span className="text-doux">—</span> },
    {
      key: 'contact',
      header: 'Contact',
      cell: (s) => (
        <span className="block text-sm">
          {s.phone && <span className="num block">{s.phone}</span>}
          {s.email && <span className="block text-doux">{s.email}</span>}
          {!s.phone && !s.email && <span className="text-doux">—</span>}
        </span>
      ),
    },
    { key: 'products', header: 'Produits', cell: (s) => <span className="text-sm">{s.products ?? '—'}</span> },
    {
      key: 'status',
      header: 'Statut',
      cell: (s) => (
        <span className="flex flex-wrap gap-1">
          {!s.active && <Stamp>Inactif</Stamp>}
          {s.isDemo && <Stamp>Démonstration</Stamp>}
        </span>
      ),
    },
  ]

  return (
    <>
      <PageHeader
        title="Catalogue"
        description="Fournisseurs, conditions de livraison et prix proposés."
        actions={
          <>
            {can('creer', 'catalog') && (
              <Button onClick={() => setCreateOpen(true)}>
                <Plus size={16} aria-hidden /> Nouveau fournisseur
              </Button>
            )}
            <Link to="/catalogue/fournisseurs/comparatif" className="btn-secondary">
              Comparer les prix
            </Link>
          </>
        }
      />
      <CatalogTabs />

      <div className="mb-4">
        <Field label="Rechercher" type="search" placeholder="Nom, contact, région ou produit" value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>

      <label className="mb-4 flex min-h-touch items-center gap-2 text-sm">
        <input type="checkbox" checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} className="h-4 w-4 accent-chantier" />
        Afficher les fournisseurs inactifs
      </label>

      <Panel cote className="min-h-32">
        {error ? (
          <div className="p-6">
            <p className="text-sm font-medium text-brique">La liste n’a pas pu être chargée : {error}</p>
            <Button variant="secondary" className="mt-3" onClick={reload}>
              Réessayer
            </Button>
          </div>
        ) : !data ? (
          <p className="p-6 text-sm text-doux">Chargement des fournisseurs…</p>
        ) : (
          <DataTable
            caption="Liste des fournisseurs"
            rows={rows}
            columns={columns}
            getRowKey={(s) => s.id}
            empty={search ? 'Aucun fournisseur ne correspond à cette recherche.' : 'Aucun fournisseur. Créez le premier avec « Nouveau fournisseur ».'}
          />
        )}
      </Panel>

      <SupplierFormModal open={createOpen} onOpenChange={setCreateOpen} onSaved={(s) => navigate(`/catalogue/fournisseurs/${s.id}`)} />
    </>
  )
}