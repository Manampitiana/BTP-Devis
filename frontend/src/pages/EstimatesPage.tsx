import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Plus } from 'lucide-react'
import { DataTable, MoneyCell, type Column } from '../components/data'
import { PageHeader } from '../components/layout'
import { Button, Field, Panel, Select, Stamp, StatusStamp, type SelectOption } from '../components/ui'
import { CreateEstimateModal } from '../features/estimates/CreateEstimateModal'
import { useAsyncData } from '../hooks/useAsyncData'
import { formatDate } from '../lib/dates'
import { isPastValidity, latestVersion, versionTotals } from '../lib/estimates'
import { STATUSES } from '../lib/status'
import { clientsService } from '../services/clients'
import { estimatesService } from '../services/estimates'
import { projectsService } from '../services/projects'
import type { Estimate } from '../types/estimate'

const STATUS_FILTER: readonly SelectOption[] = [
  { value: 'all', label: 'Tous les statuts' },
  ...Object.entries(STATUSES.devis).map(([value, info]) => ({ value, label: info.label })),
]

const normalize = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

export default function EstimatesPage() {
  const navigate = useNavigate()
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('all')
  const [createOpen, setCreateOpen] = useState(false)

  const estimates = useAsyncData(() => estimatesService.list(), [])
  const projects = useAsyncData(() => projectsService.list({ includeArchived: true }), [])
  const clients = useAsyncData(() => clientsService.list({ includeArchived: true }), [])

  const projectMap = new Map((projects.data ?? []).map((p) => [p.id, p]))
  const clientMap = new Map((clients.data ?? []).map((c) => [c.id, c.name]))

  const needle = normalize(search.trim())
  const rows = (estimates.data ?? [])
    .filter((e) => status === 'all' || latestVersion(e).status === status)
    .filter((e) => {
      if (!needle) return true
      const p = projectMap.get(e.projectId)
      return [e.number, e.title, p?.name, p ? clientMap.get(p.clientId) : undefined].some((v) => v && normalize(v).includes(needle))
    })

  const columns: Column<Estimate>[] = [
    {
      key: 'number',
      header: 'Devis',
      primary: true,
      cell: (e) => (
        <>
          <Link to={`/devis/${e.id}`} className="font-semibold hover:underline">
            <span className="num">{e.number}</span>
          </Link>
          <span className="block text-xs font-normal text-doux">{e.title}</span>
        </>
      ),
    },
    {
      key: 'project',
      header: 'Projet',
      cell: (e) => {
        const p = projectMap.get(e.projectId)
        return p ? (
          <>
            {p.name}
            <span className="block text-xs text-doux">{clientMap.get(p.clientId) ?? ''}</span>
          </>
        ) : (
          '…'
        )
      },
    },
    { key: 'version', header: 'Version', cell: (e) => <span className="num">v{latestVersion(e).number}</span> },
    {
      key: 'status',
      header: 'Statut',
      cell: (e) => {
        const v = latestVersion(e)
        return (
          <span className="flex flex-wrap gap-1">
            <StatusStamp domain="devis" status={v.status} />
            {isPastValidity(v) && <Stamp tone="verif">Validité dépassée</Stamp>}
            {e.isDemo && <Stamp>Démonstration</Stamp>}
          </span>
        )
      },
    },
    { key: 'validity', header: 'Valable jusqu’au', cell: (e) => (latestVersion(e).validUntil ? formatDate(latestVersion(e).validUntil as string) : <span className="text-doux">—</span>) },
    { key: 'total', header: 'Total à payer', align: 'right', cell: (e) => <MoneyCell value={versionTotals(latestVersion(e)).total} strong /> },
  ]

  return (
    <>
      <PageHeader
        title="Devis"
        actionsRequire={{ action: 'creer', resource: 'estimates' }}
        description="Estimations par lot, avec versions, validation et prix figés à l’émission."
        actions={
          <Button onClick={() => setCreateOpen(true)}>
            <Plus size={16} aria-hidden /> Nouveau devis
          </Button>
        }
      />

      <div className="mb-4 grid gap-4 md:grid-cols-[1fr_14rem]">
        <Field label="Rechercher" type="search" placeholder="Numéro, objet, projet ou client" value={search} onChange={(e) => setSearch(e.target.value)} />
        <Select label="Statut" value={status} onValueChange={setStatus} options={STATUS_FILTER} />
      </div>

      <Panel cote className="min-h-32">
        {estimates.error ? (
          <div className="p-6">
            <p className="text-sm font-medium text-brique">La liste n’a pas pu être chargée : {estimates.error}</p>
            <Button variant="secondary" className="mt-3" onClick={estimates.reload}>
              Réessayer
            </Button>
          </div>
        ) : !estimates.data ? (
          <p className="p-6 text-sm text-doux">Chargement des devis…</p>
        ) : (
          <>
            <p className="border-b border-trait px-4 py-2 text-xs text-doux">
              {rows.length} {rows.length > 1 ? 'devis' : 'devis'}
            </p>
            <DataTable
              caption="Liste des devis"
              rows={rows}
              columns={columns}
              getRowKey={(e) => e.id}
              empty={search || status !== 'all' ? 'Aucun devis ne correspond à ces critères.' : 'Aucun devis pour le moment. Créez le premier avec « Nouveau devis ».'}
            />
          </>
        )}
      </Panel>

      <CreateEstimateModal open={createOpen} onOpenChange={setCreateOpen} onCreated={(e) => navigate(`/devis/${e.id}`)} />
    </>
  )
}