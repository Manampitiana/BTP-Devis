import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Plus } from 'lucide-react'
import { DataTable, QtyCell, type Column } from '../components/data'
import { PageHeader } from '../components/layout'
import { Button, Field, Notice, Panel, Select, Stamp, StatusStamp, type SelectOption } from '../components/ui'
import { PROJECT_STATUS_OPTIONS, PROJECT_TYPE_LABEL } from '../features/projects/schema'
import { ProjectFormModal } from '../features/projects/ProjectFormModal'
import { useAsyncData } from '../hooks/useAsyncData'
import { useNotice } from '../hooks/useNotice'
import { clientsService } from '../services/clients'
import { projectsService } from '../services/projects'
import type { Project, ProjectStatus } from '../types/project'

const STATUS_FILTER: readonly SelectOption[] = [
  { value: 'all', label: 'Tous les statuts' },
  ...PROJECT_STATUS_OPTIONS.filter((o) => o.value !== 'archive'),
]

export default function ProjectsPage() {
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('all')
  const [showArchived, setShowArchived] = useState(false)
  const [createOpen, setCreateOpen] = useState(false)
  const { message, show } = useNotice()

  const projects = useAsyncData(
    () =>
      projectsService.list({
        search,
        status: status === 'all' ? undefined : (status as ProjectStatus),
        includeArchived: showArchived,
      }),
    [search, status, showArchived],
  )
  const clients = useAsyncData(() => clientsService.list({ includeArchived: true }), [])
  const clientNames = new Map((clients.data ?? []).map((c) => [c.id, c.name]))

  const columns: Column<Project>[] = [
    {
      key: 'name',
      header: 'Projet',
      primary: true,
      cell: (p) => (
        <>
          <Link to={`/projets/${p.id}`} className="font-semibold hover:underline">
            {p.name}
          </Link>
          <span className="block text-xs font-normal text-doux">{clientNames.get(p.clientId) ?? '…'}</span>
        </>
      ),
    },
    { key: 'ref', header: 'Référence', cell: (p) => <span className="num text-sm">{p.reference}</span> },
    { key: 'type', header: 'Type', cell: (p) => <Stamp>{PROJECT_TYPE_LABEL[p.type]}</Stamp> },
    {
      key: 'status',
      header: 'Statut',
      cell: (p) => (
        <span className="flex flex-wrap gap-1">
          <StatusStamp domain="projet" status={p.status} />
          {p.isDemo && <Stamp>Démonstration</Stamp>}
        </span>
      ),
    },
    {
      key: 'surface',
      header: 'Surface',
      align: 'right',
      cell: (p) => (p.surfaceM2 ? <QtyCell value={p.surfaceM2} unit="m2" /> : <span className="text-doux">—</span>),
    },
  ]

  const rows = projects.data
  const count = rows?.length ?? 0

  return (
    <>
      <PageHeader
        title="Projets"
        actionsRequire={{ action: 'creer', resource: 'projects' }}
        description="Chantiers en étude, en cours ou terminés, rattachés à un client."
        actions={
          <Button onClick={() => setCreateOpen(true)}>
            <Plus size={16} aria-hidden /> Nouveau projet
          </Button>
        }
      />

      {message && <Notice>{message}</Notice>}

      <div className="mb-4 grid gap-4 md:grid-cols-[1fr_14rem]">
        <Field
          label="Rechercher"
          type="search"
          placeholder="Nom, référence ou adresse"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <Select label="Statut" value={status} onValueChange={setStatus} options={STATUS_FILTER} />
      </div>

      <label className="mb-4 flex min-h-touch items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={showArchived}
          onChange={(e) => setShowArchived(e.target.checked)}
          className="h-4 w-4 accent-chantier"
        />
        Afficher les projets archivés
      </label>

      <Panel cote className="min-h-32">
        <div aria-busy={projects.loading} aria-live="polite">
          {projects.error ? (
            <div className="p-6">
              <p className="text-sm font-medium text-brique">La liste n’a pas pu être chargée : {projects.error}</p>
              <Button variant="secondary" className="mt-3" onClick={projects.reload}>
                Réessayer
              </Button>
            </div>
          ) : !rows ? (
            <p className="p-6 text-sm text-doux">Chargement des projets…</p>
          ) : (
            <>
              <p className="border-b border-trait px-4 py-2 text-xs text-doux">
                {count} {count > 1 ? 'projets' : 'projet'}
              </p>
              <DataTable
                caption="Liste des projets"
                rows={rows}
                columns={columns}
                getRowKey={(p) => p.id}
                empty={
                  search || status !== 'all'
                    ? 'Aucun projet ne correspond à ces critères.'
                    : 'Aucun projet pour le moment. Créez le premier avec « Nouveau projet ».'
                }
              />
            </>
          )}
        </div>
      </Panel>

      <ProjectFormModal
        open={createOpen}
        onOpenChange={setCreateOpen}
        onSaved={(p) => {
          show(`Projet « ${p.name} » créé (${p.reference}).`)
          projects.reload()
        }}
      />
    </>
  )
}