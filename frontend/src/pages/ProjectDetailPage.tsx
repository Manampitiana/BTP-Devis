import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Pencil, Ruler, TrendingUp } from 'lucide-react'
import { QtyCell } from '../components/data'
import { PageHeader } from '../components/layout'
import { Button, DetailRow as Row, Notice, Panel, Select, Stamp, StatusStamp } from '../components/ui'
import { PROJECT_STATUS_OPTIONS, PROJECT_TYPE_LABEL } from '../features/projects/schema'
import { ProjectFiles } from '../features/projects/ProjectFiles'
import { ProjectFormModal } from '../features/projects/ProjectFormModal'
import { ProjectStructure } from '../features/rooms/ProjectStructure'
import { useAsyncData } from '../hooks/useAsyncData'
import { useNotice } from '../hooks/useNotice'
import { formatDate } from '../lib/dates'
import { clientsService } from '../services/clients'
import { projectsService } from '../services/projects'
import type { ProjectStatus } from '../types/project'
import { useAuth } from '../contexts/AuthContext'

const date = (iso?: string) => (iso ? formatDate(iso) : undefined)

export default function ProjectDetailPage() {
  const { projectId = '' } = useParams()
  const { can } = useAuth()
  const { data: project, loading, error, reload } = useAsyncData(() => projectsService.get(projectId), [projectId])
  const { data: client } = useAsyncData(
    () => (project ? clientsService.get(project.clientId) : Promise.resolve(null)),
    [project?.clientId],
  )
  const [editOpen, setEditOpen] = useState(false)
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

  if (project === undefined && loading) return <p className="text-sm text-doux">Chargement de la fiche…</p>

  if (!project) {
    return (
      <Panel className="p-6">
        <h1 className="text-xl md:text-3xl">Projet introuvable</h1>
        <p className="mt-2 text-sm text-doux">Cette fiche n’existe pas ou a été retirée.</p>
        <Link to="/projets" className="btn-primary mt-4">
          Retour aux projets
        </Link>
      </Panel>
    )
  }

  async function changeStatus(next: string) {
    if (!project || next === project.status) return
    setBusy(true)
    try {
      await projectsService.setStatus(project.id, next as ProjectStatus)
      show('Statut mis à jour.')
      reload()
    } catch (e) {
      show(e instanceof Error ? e.message : 'Le statut n’a pas pu être changé. Réessayez.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <PageHeader
        title={project.name}
        description={`${project.reference}, ${PROJECT_TYPE_LABEL[project.type].toLowerCase()}`}
        actions={
          <>
            {can('consulter', 'metre') && (
              <Link to={`/projets/${project.id}/metre`} className="btn-primary">
                <Ruler size={16} aria-hidden /> Métré
              </Link>
            )}
            {can('consulter', 'expenses') && (
              <Link to={`/projets/${project.id}/suivi`} className="btn-secondary">
                <TrendingUp size={16} aria-hidden /> Suivi réel
              </Link>
            )}
            {can('modifier', 'projects') && (
              <Button variant="secondary" onClick={() => setEditOpen(true)}>
                <Pencil size={16} aria-hidden /> Modifier
              </Button>
            )}
          </>
        }
      />

      {message && <Notice>{message}</Notice>}

      <Panel cote className="mb-6 flex flex-wrap items-end justify-between gap-4 p-5">
        <div className="flex flex-wrap items-center gap-2">
          <StatusStamp domain="projet" status={project.status} />
          {project.isDemo && <Stamp>Démonstration</Stamp>}
        </div>
        <div className="w-full sm:w-64">
          <Select
            label="Changer le statut"
            value={project.status}
            onValueChange={changeStatus}
            options={PROJECT_STATUS_OPTIONS}
            disabled={busy || !can('modifier', 'projects')}
          />
        </div>
      </Panel>

      <div className="grid gap-6 md:grid-cols-2">
        <Panel className="p-5">
          <h2 className="mb-2 text-xl">Chantier</h2>
          <dl className="divide-y divide-trait">
            <Row label="Client">
              {client && (
                <Link to={`/clients/${client.id}`} className="font-medium underline-offset-2 hover:underline">
                  {client.name}
                </Link>
              )}
            </Row>
            <Row label="Adresse">{project.siteAddress}</Row>
            <Row label="Responsable">{project.manager}</Row>
          </dl>
        </Panel>

        <Panel className="p-5">
          <h2 className="mb-2 text-xl">Caractéristiques</h2>
          <dl className="divide-y divide-trait">
            <Row label="Surface">{project.surfaceM2 && <QtyCell value={project.surfaceM2} unit="m2" />}</Row>
            <Row label="Niveaux">{project.levels && <span className="num">{project.levels}</span>}</Row>
            <Row label="Description">{project.description}</Row>
          </dl>
        </Panel>

        <Panel className="p-5 md:col-span-2">
          <h2 className="mb-2 text-xl">Planning</h2>
          <dl className="grid gap-x-8 divide-y divide-trait md:grid-cols-2 md:divide-y-0">
            <div className="divide-y divide-trait">
              <Row label="Début prévu">{date(project.plannedStart)}</Row>
              <Row label="Fin prévue">{date(project.plannedEnd)}</Row>
            </div>
            <div className="divide-y divide-trait">
              <Row label="Début réel">{date(project.actualStart)}</Row>
              <Row label="Fin réelle">{date(project.actualEnd)}</Row>
            </div>
          </dl>
        </Panel>

        {can('consulter', 'metre') && <ProjectStructure project={project} />}

        <ProjectFiles projectId={project.id} />
      </div>

      <ProjectFormModal
        open={editOpen}
        onOpenChange={setEditOpen}
        project={project}
        onSaved={() => {
          show('Modifications enregistrées.')
          reload()
        }}
      />
    </>
  )
}