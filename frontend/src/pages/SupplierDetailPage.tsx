import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Ban, CircleCheck, Pencil } from 'lucide-react'
import { DataTable, MoneyCell, type Column } from '../components/data'
import { PageHeader } from '../components/layout'
import { Button, DetailRow as Row, Notice, Panel, Stamp } from '../components/ui'
import { PriceStateStamp } from '../features/materials/PriceStateStamp'
import { SupplierFormModal } from '../features/suppliers/SupplierFormModal'
import { CatalogTabs } from '../features/works/CatalogTabs'
import { useAsyncData } from '../hooks/useAsyncData'
import { useNotice } from '../hooks/useNotice'
import { formatDate } from '../lib/dates'
import { compareMaterials, type ComparisonRow } from '../lib/suppliers'
import { UNITS } from '../lib/units'
import { materialsService } from '../services/catalog'
import { suppliersService } from '../services/suppliers'

const pct = (n: number) => `${String(n).replace('.', ',')} %`

export default function SupplierDetailPage() {
  const { supplierId = '' } = useParams()
  const supplier = useAsyncData(() => suppliersService.get(supplierId), [supplierId])
  const everyone = useAsyncData(() => suppliersService.list({ includeInactive: true }), [])
  const materials = useAsyncData(() => materialsService.list({ includeInactive: true }), [])
  const [editOpen, setEditOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const { message, show } = useNotice()

  if (supplier.error) {
    return (
      <Panel className="p-6">
        <p className="text-sm font-medium text-brique">La fiche n’a pas pu être chargée : {supplier.error}</p>
        <Button variant="secondary" className="mt-3" onClick={supplier.reload}>
          Réessayer
        </Button>
      </Panel>
    )
  }
  if (supplier.data === undefined && supplier.loading) return <p className="text-sm text-doux">Chargement de la fiche…</p>

  const s = supplier.data
  if (!s) {
    return (
      <Panel className="p-6">
        <h1 className="text-xl md:text-3xl">Fournisseur introuvable</h1>
        <p className="mt-2 text-sm text-doux">Cette fiche n’existe pas ou a été retirée.</p>
        <Link to="/catalogue/fournisseurs" className="btn-primary mt-4">
          Retour aux fournisseurs
        </Link>
      </Panel>
    )
  }

  // Comparaison avec tous les fournisseurs, pour dire si ses prix sont les meilleurs.
  const comparison = compareMaterials(materials.data ?? [], everyone.data ?? [])
  const mine = comparison.filter((c) => c.cells.some((cell) => cell.supplierId === s.id && cell.entry))
  const cellOf = (r: ComparisonRow) => r.cells.find((c) => c.supplierId === s.id)!

  async function toggle() {
    if (!s) return
    setBusy(true)
    try {
      await suppliersService.setActive(s.id, !s.active)
      show(s.active ? 'Fournisseur désactivé.' : 'Fournisseur réactivé.')
      supplier.reload()
    } finally {
      setBusy(false)
    }
  }

  const columns: Column<ComparisonRow>[] = [
    {
      key: 'material',
      header: 'Matériau',
      primary: true,
      cell: (r) => (
        <Link to={`/catalogue/${r.row.material.id}`} className="font-semibold hover:underline">
          {r.row.material.name}
        </Link>
      ),
    },
    { key: 'unit', header: 'Unité', cell: (r) => <span className="num">{UNITS[r.row.material.purchaseUnit].symbol}</span> },
    { key: 'price', header: 'Prix', align: 'right', cell: (r) => <MoneyCell value={cellOf(r).entry?.price ?? 0} strong /> },
    { key: 'since', header: 'En vigueur depuis', cell: (r) => formatDate(cellOf(r).entry?.effectiveDate ?? '') },
    { key: 'state', header: 'État du prix', cell: (r) => <PriceStateStamp state={cellOf(r).state ?? 'ok'} ageDays={cellOf(r).ageDays} /> },
    {
      key: 'compare',
      header: 'Comparaison',
      cell: (r) => {
        const c = cellOf(r)
        if (r.pricedCount < 2) return <span className="text-sm text-doux">Seul fournisseur</span>
        if (c.isBest) return <Stamp tone="ok">Meilleur prix</Stamp>
        return <span className="num text-sm">+{pct(c.gapPct ?? 0)} par rapport au meilleur</span>
      },
    },
  ]

  return (
    <>
      <PageHeader
        title={s.name}
        description={s.region ?? 'Fournisseur'}
        actions={
          <>
            <Button variant="secondary" onClick={() => setEditOpen(true)}>
              <Pencil size={16} aria-hidden /> Modifier
            </Button>
            <Button variant="quiet" loading={busy} onClick={toggle}>
              {s.active ? <Ban size={16} aria-hidden /> : <CircleCheck size={16} aria-hidden />}
              {s.active ? 'Désactiver' : 'Réactiver'}
            </Button>
          </>
        }
      />
      <CatalogTabs />

      {message && <Notice>{message}</Notice>}

      <div className="mb-4 flex flex-wrap gap-2">
        {!s.active && <Stamp>Inactif</Stamp>}
        {s.isDemo && <Stamp>Démonstration</Stamp>}
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <Panel cote className="p-5">
          <h2 className="mb-2 text-xl">Contact</h2>
          <dl className="divide-y divide-trait">
            <Row label="Personne">{s.contactName}</Row>
            <Row label="Téléphone">{s.phone && <span className="num">{s.phone}</span>}</Row>
            <Row label="E-mail">{s.email}</Row>
            <Row label="Adresse">{s.address}</Row>
          </dl>
        </Panel>

        <Panel cote className="p-5">
          <h2 className="mb-2 text-xl">Livraison et produits</h2>
          <dl className="divide-y divide-trait">
            <Row label="Zone">{s.region}</Row>
            <Row label="Livraison">{s.deliveryTerms}</Row>
            <Row label="Produits">{s.products}</Row>
          </dl>
        </Panel>

        <Panel as="section" className="md:col-span-2">
          <h2 className="p-5 pb-3 text-xl">Prix proposés</h2>
          {!materials.data || !everyone.data ? (
            <p className="p-5 pt-0 text-sm text-doux">Chargement des prix…</p>
          ) : (
            <DataTable
              caption={`Prix proposés par ${s.name}`}
              rows={mine}
              columns={columns}
              getRowKey={(r) => r.row.material.id}
              empty="Aucun prix enregistré pour ce fournisseur. Ajoutez un prix depuis la fiche d’un matériau, en choisissant ce fournisseur."
            />
          )}
        </Panel>
      </div>

      <SupplierFormModal
        open={editOpen}
        onOpenChange={setEditOpen}
        supplier={s}
        onSaved={() => {
          show('Modifications enregistrées.')
          supplier.reload()
        }}
      />
    </>
  )
}