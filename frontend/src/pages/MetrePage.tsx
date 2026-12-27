import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, Pencil, Plus } from 'lucide-react'
import { DataTable, QtyCell, type Column } from '../components/data'
import { PageHeader } from '../components/layout'
import { Alert, Button, Modal, Notice, Panel, Stamp, StatusStamp } from '../components/ui'
import { MaterialsTakeoff } from '../features/metre/MaterialsTakeoff'
import { MetreLineModal } from '../features/metre/MetreLineModal'
import { useAsyncData } from '../hooks/useAsyncData'
import { useNotice } from '../hooks/useNotice'
import { needsValidation } from '../lib/metre'
import { formatParam } from '../lib/rooms'
import { materialsService } from '../services/catalog'
import { metreService } from '../services/metre'
import { projectsService } from '../services/projects'
import { structureService } from '../services/structure'
import { worksService } from '../services/works'
import type { MetreLine } from '../types/metre'

export default function MetrePage() {
  const { projectId = '' } = useParams()
  const project = useAsyncData(() => projectsService.get(projectId), [projectId])
  const structure = useAsyncData(() => structureService.load(projectId), [projectId])
  const works = useAsyncData(() => worksService.listItems({ includeInactive: true }), [])
  const mats = useAsyncData(() => materialsService.list({ includeInactive: true }), [])
  const metre = useAsyncData(() => metreService.list(projectId), [projectId])

  const [modal, setModal] = useState<{ line?: MetreLine } | null>(null)
  const [toDelete, setToDelete] = useState<MetreLine | null>(null)
  const [busy, setBusy] = useState(false)
  const { message, show } = useNotice()

  const failed = project.error || structure.error || works.error || mats.error || metre.error
  if (failed) {
    return (
      <Panel className="p-6">
        <p className="text-sm font-medium text-brique">Le métré n’a pas pu être chargé : {failed}</p>
        <Button
          variant="secondary"
          className="mt-3"
          onClick={() => {
            project.reload()
            structure.reload()
            works.reload()
            mats.reload()
            metre.reload()
          }}
        >
          Réessayer
        </Button>
      </Panel>
    )
  }

  if (!project.data || !structure.data || !works.data || !mats.data || !metre.data) {
    if (project.data === null) {
      return (
        <Panel className="p-6">
          <h1 className="text-xl md:text-3xl">Projet introuvable</h1>
          <Link to="/projets" className="btn-primary mt-4">
            Retour aux projets
          </Link>
        </Panel>
      )
    }
    return <p className="text-sm text-doux">Chargement du métré…</p>
  }

  const { levels, rooms } = structure.data
  const items = works.data
  const lines = metre.data
  const itemMap = new Map(items.map((i) => [i.id, i]))
  const materialMap = new Map(mats.data.map((r) => [r.material.id, r]))
  const roomMap = new Map(rooms.map((r) => [r.id, r]))
  const levelMap = new Map(levels.map((l) => [l.id, l]))
  const activeItems = items.filter((i) => i.active)
  const pending = lines.filter((l) => needsValidation(l.status)).length

  async function confirmDelete() {
    if (!toDelete) return
    setBusy(true)
    try {
      await metreService.remove(toDelete.id)
      show('Ligne de métré supprimée.')
      setToDelete(null)
      metre.reload()
    } finally {
      setBusy(false)
    }
  }

  const columns: Column<MetreLine>[] = [
    {
      key: 'item',
      header: 'Ouvrage',
      primary: true,
      cell: (l) => {
        const item = itemMap.get(l.workItemId)
        return item ? (
          <>
            <Link to={`/catalogue/ouvrages/${item.id}`} className="font-semibold hover:underline">
              {item.name}
            </Link>
            <span className="num block text-xs font-normal text-doux">{item.code}</span>
          </>
        ) : (
          <span className="text-brique">Ouvrage introuvable</span>
        )
      },
    },
    {
      key: 'where',
      header: 'Pièce',
      cell: (l) => {
        const room = l.roomId ? roomMap.get(l.roomId) : undefined
        return room ? `${levelMap.get(room.levelId)?.name ?? ''}, ${room.name}` : <span className="text-doux">—</span>
      },
    },
    {
      key: 'qty',
      header: 'Quantité',
      align: 'right',
      cell: (l) => <QtyCell value={l.result.value} unit={l.result.unit} status={l.status === 'a_verifier' ? 'a_verifier' : undefined} />,
    },
    {
      key: 'method',
      header: 'Calcul',
      cell: (l) =>
        l.result.manual ? (
          <Stamp tone="verif">Saisie manuelle</Stamp>
        ) : (
          <span className="num text-xs text-doux">
            {l.result.formula}
            {'  ·  '}
            {Object.entries(l.result.params).map(([k, v]) => `${k} = ${formatParam(v)}`).join('  ·  ')}
          </span>
        ),
    },
    {
      key: 'status',
      header: 'Statut',
      cell: (l) => (
        <span className="flex flex-wrap gap-1">
          <StatusStamp domain="mesure" status={l.status} />
          {itemMap.get(l.workItemId)?.structural && <Stamp tone="verif">Structurel</Stamp>}
        </span>
      ),
    },
    {
      key: 'edit',
      header: 'Action',
      align: 'right',
      cell: (l) => (
        <Button variant="quiet" onClick={() => setModal({ line: l })} aria-label="Modifier cette ligne">
          <Pencil size={16} aria-hidden /> Modifier
        </Button>
      ),
    },
  ]

  return (
    <>
      <Link to={`/projets/${projectId}`} className="mb-4 inline-flex min-h-touch items-center gap-1 text-sm text-doux hover:text-encre">
        <ArrowLeft size={16} aria-hidden /> Retour à la fiche projet
      </Link>

      <PageHeader
        title="Métré"
        actionsRequire={{ action: 'creer', resource: 'metre' }}
        description={`${project.data.reference}, ${project.data.name}`}
        actions={
          <Button onClick={() => setModal({})}>
            <Plus size={16} aria-hidden /> Ajouter une ligne
          </Button>
        }
      />

      {message && <Notice>{message}</Notice>}
      {pending > 0 && (
        <Alert>
          {pending} {pending > 1 ? 'lignes sont à valider' : 'ligne est à valider'} avant d’être utilisée{pending > 1 ? 's' : ''} dans un devis.
        </Alert>
      )}

      <div className="space-y-6">
        <Panel as="section" cote>
          <div className="p-5 pb-3">
            <h2 className="text-xl">Lignes de métré</h2>
            <p className="mt-1 text-sm text-doux">
              Chaque quantité garde sa formule et ses paramètres. Elle ne change pas si une pièce est modifiée ensuite.
            </p>
          </div>
          <DataTable
            caption="Lignes de métré du projet"
            rows={lines}
            columns={columns}
            getRowKey={(l) => l.id}
            empty="Aucune ligne de métré. Ajoutez-en une avec « Ajouter une ligne »."
          />
        </Panel>

        <MaterialsTakeoff lines={lines} items={itemMap} materials={materialMap} />
      </div>

      <MetreLineModal
        open={modal !== null}
        onOpenChange={(o) => !o && setModal(null)}
        projectId={projectId}
        items={activeItems}
        rooms={rooms}
        levels={levels}
        line={modal?.line}
        onSaved={() => {
          show('Ligne de métré enregistrée.')
          metre.reload()
        }}
        onRequestDelete={(l) => {
          setModal(null)
          setToDelete(l)
        }}
      />

      <Modal
        open={toDelete !== null}
        onOpenChange={(o) => !o && setToDelete(null)}
        title="Supprimer cette ligne ?"
        description="La quantité et son calcul seront supprimés. Cette action est irréversible."
        footer={
          <>
            <Button variant="quiet" onClick={() => setToDelete(null)}>
              Annuler
            </Button>
            <Button variant="danger" loading={busy} onClick={confirmDelete}>
              Supprimer
            </Button>
          </>
        }
      />
    </>
  )
}