import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Ban, CircleCheck, Pencil, Plus } from 'lucide-react'
import { DataTable, MoneyCell, type Column } from '../components/data'
import { PageHeader } from '../components/layout'
import { Alert, Button, DetailRow as Row, Notice, Panel, Stamp, StatusStamp } from '../components/ui'
import { MaterialFormModal } from '../features/materials/MaterialFormModal'
import { PriceFormModal } from '../features/materials/PriceFormModal'
import { PriceStateStamp } from '../features/materials/PriceStateStamp'
import { PRICE_SOURCE_LABEL } from '../features/materials/schema'
import { useAsyncData } from '../hooks/useAsyncData'
import { useNotice } from '../hooks/useNotice'
import { formatDate } from '../lib/dates'
import { convert, UNITS, formatQty } from '../lib/units'
import { formatAr } from '../lib/money'
import { currentPrice, pricePerUseUnit, priceState, todayIso } from '../lib/pricing'
import { materialsService } from '../services/catalog'
import type { PriceEntry } from '../types/catalog'

export default function MaterialDetailPage() {
  const { materialId = '' } = useParams()
  const { data, loading, error, reload } = useAsyncData(() => materialsService.get(materialId), [materialId])
  const [editOpen, setEditOpen] = useState(false)
  const [priceOpen, setPriceOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const { message, show } = useNotice()

  if (error) {
    return (
      <Panel className="p-6">
        <p className="text-sm font-medium text-brique">La fiche n’a pas pu être chargée : {error}</p>
        <Button variant="secondary" className="mt-3" onClick={reload}>
          Réessayer
        </Button>
      </Panel>
    )
  }

  if (data === undefined && loading) return <p className="text-sm text-doux">Chargement de la fiche…</p>

  if (!data) {
    return (
      <Panel className="p-6">
        <h1 className="text-xl md:text-3xl">Matériau introuvable</h1>
        <p className="mt-2 text-sm text-doux">Cette fiche n’existe pas ou a été retirée.</p>
        <Link to="/catalogue" className="btn-primary mt-4">
          Retour au catalogue
        </Link>
      </Panel>
    )
  }

  const { material, prices } = data
  const current = currentPrice(prices)
  const { state, ageDays } = priceState(current)
  const today = todayIso()
  const purchase = UNITS[material.purchaseUnit].symbol
  const use = UNITS[material.useUnit].symbol
  const perUse = current ? pricePerUseUnit(current.price, material.purchaseUnit, material.useUnit, material.conversions) : undefined
  const factor = convert(1, material.purchaseUnit, material.useUnit, material.conversions)

  async function toggleStatus() {
    setBusy(true)
    try {
      const next = material.status === 'actif' ? 'inactif' : 'actif'
      await materialsService.setStatus(material.id, next)
      show(next === 'actif' ? 'Matériau réactivé.' : 'Matériau désactivé.')
      reload()
    } finally {
      setBusy(false)
    }
  }

  const sorted = [...prices].sort((a, b) => b.effectiveDate.localeCompare(a.effectiveDate))

  const columns: Column<PriceEntry>[] = [
    {
      key: 'date',
      header: 'Date d’effet',
      primary: true,
      cell: (p) => (
        <span className="flex flex-wrap items-center gap-2">
          {formatDate(p.effectiveDate)}
          {p.id === current?.id && <Stamp tone="actif">Actuel</Stamp>}
          {p.effectiveDate > today && <Stamp>À venir</Stamp>}
        </span>
      ),
    },
    { key: 'price', header: `Prix / ${purchase}`, align: 'right', cell: (p) => <MoneyCell value={p.price} strong /> },
    { key: 'supplier', header: 'Fournisseur', cell: (p) => p.supplier ?? <span className="text-doux">—</span> },
    { key: 'region', header: 'Région', cell: (p) => p.region },
    {
      key: 'source',
      header: 'Source',
      cell: (p) => (
        <>
          {PRICE_SOURCE_LABEL[p.source]}
          {p.sourceNote && <span className="block text-xs text-doux">{p.sourceNote}</span>}
        </>
      ),
    },
    {
      key: 'by',
      header: 'Saisi par',
      cell: (p) => (
        <span className="text-xs text-doux">
          {p.recordedBy}, {formatDate(p.recordedAt)}
        </span>
      ),
    },
  ]

  return (
    <>
      <PageHeader
        title={material.name}
        actionsRequire={{ action: 'modifier', resource: 'catalog' }}
        description={`${material.reference}, ${material.category.toLowerCase()}`}
        actions={
          <>
            <Button onClick={() => setPriceOpen(true)}>
              <Plus size={16} aria-hidden /> Ajouter un prix
            </Button>
            <Button variant="secondary" onClick={() => setEditOpen(true)}>
              <Pencil size={16} aria-hidden /> Modifier
            </Button>
            <Button variant="quiet" loading={busy} onClick={toggleStatus}>
              {material.status === 'actif' ? <Ban size={16} aria-hidden /> : <CircleCheck size={16} aria-hidden />}
              {material.status === 'actif' ? 'Désactiver' : 'Réactiver'}
            </Button>
          </>
        }
      />

      {message && <Notice>{message}</Notice>}

      {state === 'manquant' && (
        <Alert tone="erreur">Aucun prix n’est enregistré. Ajoutez-en un avant d’utiliser ce matériau dans un devis.</Alert>
      )}
      {state === 'ancien' && (
        <Alert>Le dernier prix date de {ageDays} jours. Vérifiez-le avant de l’utiliser dans un nouveau devis.</Alert>
      )}

      <div className="mb-4 flex flex-wrap gap-2">
        <StatusStamp domain="materiau" status={material.status} />
        <PriceStateStamp state={state} ageDays={ageDays} />
        {material.isDemo && <Stamp>Démonstration</Stamp>}
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <Panel cote className="p-5">
          <h2 className="mb-2 text-xl">Fiche</h2>
          <dl className="divide-y divide-trait">
            <Row label="Catégorie">{material.category}</Row>
            <Row label="Spécification">{material.specification}</Row>
            <Row label="Marque">{material.brand}</Row>
            <Row label="Unité d’achat">{`${UNITS[material.purchaseUnit].label} (${purchase})`}</Row>
            <Row label="Unité d’usage">{`${UNITS[material.useUnit].label} (${use})`}</Row>
            <Row label="Conversion">
              {material.purchaseUnit === material.useUnit ? (
                <span className="text-doux">Aucune, même unité</span>
              ) : factor.ok ? (
                <span className="num">{`1 ${purchase} = ${formatQty(factor.value, material.useUnit)}`}</span>
              ) : (
                <span className="text-brique">Non définie</span>
              )}
            </Row>
          </dl>
        </Panel>

        <Panel cote className="p-5">
          <h2 className="mb-2 text-xl">Prix actuel</h2>
          {current ? (
            <dl className="divide-y divide-trait">
              <Row label={`Par ${purchase}`}>
                <span className="num text-xl font-semibold">{formatAr(current.price)}</span>
              </Row>
              {material.purchaseUnit !== material.useUnit && (
                <Row label={`Par ${use}`}>
                  {perUse?.ok ? (
                    <span className="num">
                      {formatAr(perUse.value)} <span className="text-xs text-doux">(arrondi)</span>
                    </span>
                  ) : (
                    <span className="text-brique">{perUse?.error}</span>
                  )}
                </Row>
              )}
              <Row label="En vigueur depuis">{formatDate(current.effectiveDate)}</Row>
              <Row label="Fournisseur">{current.supplier}</Row>
              <Row label="Région">{current.region}</Row>
              <Row label="Source">{PRICE_SOURCE_LABEL[current.source]}</Row>
            </dl>
          ) : (
            <p className="text-sm text-doux">Aucun prix en vigueur.</p>
          )}
        </Panel>

        <Panel className="md:col-span-2">
          <h2 className="p-5 pb-3 text-xl">Historique des prix</h2>
          <DataTable
            caption={`Historique des prix de ${material.name}`}
            rows={sorted}
            columns={columns}
            getRowKey={(p) => p.id}
            empty="Aucun prix enregistré pour ce matériau."
          />
        </Panel>
      </div>

      <MaterialFormModal
        open={editOpen}
        onOpenChange={setEditOpen}
        material={material}
        onSaved={() => {
          show('Modifications enregistrées.')
          reload()
        }}
      />

      <PriceFormModal
        open={priceOpen}
        onOpenChange={setPriceOpen}
        material={material}
        onSaved={() => {
          show('Prix ajouté. L’ancien prix reste dans l’historique.')
          reload()
        }}
      />
    </>
  )
}