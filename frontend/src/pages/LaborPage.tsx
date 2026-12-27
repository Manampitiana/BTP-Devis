import { useState } from 'react'
import { Plus } from 'lucide-react'
import { DataTable, MoneyCell, type Column } from '../components/data'
import { PageHeader } from '../components/layout'
import { Button, Notice, Panel, Stamp } from '../components/ui'
import { LaborFormModal } from '../features/labor/LaborFormModal'
import { CatalogTabs } from '../features/works/CatalogTabs'
import { useAsyncData } from '../hooks/useAsyncData'
import { useNotice } from '../hooks/useNotice'
import { UNITS } from '../lib/units'
import { laborService } from '../services/labor'
import type { LaborRate } from '../types/labor'

export default function LaborPage() {
  const [showInactive, setShowInactive] = useState(false)
  const [modal, setModal] = useState<{ rate?: LaborRate } | null>(null)
  const [busyId, setBusyId] = useState<string>()
  const { message, show } = useNotice()
  const { data, error, reload } = useAsyncData(() => laborService.list({ includeInactive: showInactive }), [showInactive])

  async function toggle(r: LaborRate) {
    setBusyId(r.id)
    try {
      await laborService.setActive(r.id, !r.active)
      show(r.active ? `Tarif « ${r.name} » désactivé.` : `Tarif « ${r.name} » réactivé.`)
      reload()
    } finally {
      setBusyId(undefined)
    }
  }

  const columns: Column<LaborRate>[] = [
    {
      key: 'name',
      header: 'Métier ou prestation',
      primary: true,
      cell: (r) => (
        <span className="flex flex-wrap items-center gap-2">
          {r.name}
          {!r.active && <Stamp>Inactif</Stamp>}
          {r.isDemo && <Stamp>Démonstration</Stamp>}
        </span>
      ),
    },
    { key: 'unit', header: 'Unité', cell: (r) => <span className="num">{UNITS[r.unit].symbol}</span> },
    { key: 'cost', header: 'Coût interne', align: 'right', cell: (r) => <MoneyCell value={r.cost} /> },
    { key: 'price', header: 'Prix de vente', align: 'right', cell: (r) => <MoneyCell value={r.price} strong /> },
    {
      key: 'margin',
      header: 'Marge',
      align: 'right',
      cell: (r) => <span className="num">{r.price > 0 ? `${Math.round(((r.price - r.cost) / r.price) * 100)} %` : '—'}</span>,
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      cell: (r) => (
        <span className="flex flex-wrap justify-end gap-1">
          <Button variant="quiet" onClick={() => setModal({ rate: r })} aria-label={`Modifier ${r.name}`}>
            Modifier
          </Button>
          <Button variant="quiet" loading={busyId === r.id} onClick={() => toggle(r)}>
            {r.active ? 'Désactiver' : 'Réactiver'}
          </Button>
        </span>
      ),
    },
  ]

  return (
    <>
      <PageHeader
        title="Catalogue"
        actionsRequire={{ action: 'creer', resource: 'catalog' }}
        description="Tarifs de main-d’œuvre : le coût interne reste séparé du prix de vente utilisé dans les devis."
        actions={
          <Button onClick={() => setModal({})}>
            <Plus size={16} aria-hidden /> Nouveau tarif
          </Button>
        }
      />
      <CatalogTabs />

      {message && <Notice>{message}</Notice>}

      <label className="mb-4 flex min-h-touch items-center gap-2 text-sm">
        <input type="checkbox" checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} className="h-4 w-4 accent-chantier" />
        Afficher les tarifs inactifs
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
          <p className="p-6 text-sm text-doux">Chargement des tarifs…</p>
        ) : (
          <DataTable caption="Tarifs de main-d’œuvre" rows={data} columns={columns} getRowKey={(r) => r.id} empty="Aucun tarif. Créez le premier avec « Nouveau tarif »." />
        )}
      </Panel>

      <LaborFormModal
        open={modal !== null}
        onOpenChange={(o) => !o && setModal(null)}
        rate={modal?.rate}
        onSaved={(r) => {
          show(`Tarif « ${r.name} » enregistré.`)
          reload()
        }}
      />
    </>
  )
}