import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Pencil, Plus } from 'lucide-react'
import { DataTable, QtyCell, type Column } from '../../components/data'
import { Button, Modal, Notice, Panel, Stamp, StatusStamp } from '../../components/ui'
import { useAuth } from '../../contexts/AuthContext'
import { useAsyncData } from '../../hooks/useAsyncData'
import { useNotice } from '../../hooks/useNotice'
import { computeRoom, formatDims, totalFloorArea } from '../../lib/rooms'
import { formatQty } from '../../lib/units'
import { structureService } from '../../services/structure'
import type { Project } from '../../types/project'
import type { Level, Room } from '../../types/structure'
import { LevelFormModal } from './LevelFormModal'
import { LevelPlan } from './LevelPlan'
import { RoomFormModal } from './RoomFormModal'
import { SOURCE_LABEL } from './schema'

export function ProjectStructure({ project }: { project: Project }) {
  const { can } = useAuth()
  const { data, error, reload } = useAsyncData(() => structureService.load(project.id), [project.id])
  const { message, show } = useNotice()

  const [levelModal, setLevelModal] = useState<{ level?: Level } | null>(null)
  const [roomModal, setRoomModal] = useState<{ levelId: string; room?: Room } | null>(null)
  const [roomToDelete, setRoomToDelete] = useState<Room | null>(null)
  const [levelToDelete, setLevelToDelete] = useState<Level | null>(null)
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState<string>()

  const levels = data?.levels ?? []
  const rooms = data?.rooms ?? []

  async function confirmDelete() {
    setBusy(true)
    setActionError(undefined)
    try {
      if (roomToDelete) {
        await structureService.deleteRoom(roomToDelete.id)
        show(`Pièce « ${roomToDelete.name} » supprimée.`)
        setRoomToDelete(null)
      } else if (levelToDelete) {
        await structureService.deleteLevel(levelToDelete.id)
        show(`Niveau « ${levelToDelete.name} » supprimé.`)
        setLevelToDelete(null)
      }
      reload()
    } catch (e) {
      setActionError(e instanceof Error ? e.message : 'La suppression a échoué.')
    } finally {
      setBusy(false)
    }
  }

  const columns = (onEdit: (r: Room) => void): Column<Room>[] => [
    {
      key: 'name',
      header: 'Pièce',
      primary: true,
      cell: (r) => (
        <>
          {r.name}
          <span className="block text-xs font-normal text-doux">
            {SOURCE_LABEL[r.source]}
            {r.sourceNote ? `, ${r.sourceNote}` : ''}
          </span>
        </>
      ),
    },
    { key: 'dims', header: 'Dimensions', cell: (r) => <span className="num whitespace-nowrap text-sm">{formatDims(r)}</span> },
    {
      key: 'area',
      header: 'Surface au sol',
      align: 'right',
      cell: (r) => {
        const a = computeRoom(r).floorArea
        return a.ok ? <QtyCell value={a.value.value} unit="m2" /> : <span className="text-doux">—</span>
      },
    },
    {
      key: 'volume',
      header: 'Volume',
      align: 'right',
      cell: (r) => {
        const v = computeRoom(r).volume
        return v.ok ? <QtyCell value={v.value.value} unit="m3" /> : <span className="text-doux">—</span>
      },
    },
    { key: 'status', header: 'Statut', cell: (r) => <StatusStamp domain="mesure" status={r.status} /> },
    {
      key: 'edit',
      header: 'Action',
      align: 'right',
      cell: (r) => (
        <Button variant="quiet" onClick={() => onEdit(r)} aria-label={`Modifier ${r.name}`}>
          <Pencil size={16} aria-hidden /> Modifier
        </Button>
      ),
    },
  ]

  const totalArea = totalFloorArea(rooms)

  return (
    <Panel as="section" className="p-5 md:col-span-2">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl">Niveaux, pièces et dimensions</h2>
          {data && (
            <p className="mt-1 text-sm text-doux">
              {levels.length} {levels.length > 1 ? 'niveaux' : 'niveau'}, {rooms.length} {rooms.length > 1 ? 'pièces' : 'pièce'}, surface au sol
              cumulée <span className="num">{formatQty(totalArea, 'm2')}</span>
              {project.surfaceM2 ? (
                <>
                  {' '}
                  (surface déclarée du projet : <span className="num">{formatQty(project.surfaceM2, 'm2')}</span>)
                </>
              ) : null}
            </p>
          )}
        </div>
        <Button variant="secondary" onClick={() => setLevelModal({})}>
          <Plus size={16} aria-hidden /> Ajouter un niveau
        </Button>
      </div>

      {project.isDemo && (
        <p className="mt-3">
          <Stamp>Données de démonstration</Stamp>
        </p>
      )}
      {message && (
        <div className="mt-4">
          <Notice>{message}</Notice>
        </div>
      )}

      {error ? (
        <div className="mt-4">
          <p className="text-sm font-medium text-brique">Les niveaux n’ont pas pu être chargés : {error}</p>
          <Button variant="secondary" className="mt-3" onClick={reload}>
            Réessayer
          </Button>
        </div>
      ) : !data ? (
        <p className="mt-4 text-sm text-doux">Chargement des niveaux…</p>
      ) : levels.length === 0 ? (
        <p className="mt-4 border border-dashed border-trait p-4 text-sm text-doux">
          Aucun niveau pour ce projet. Ajoutez un niveau pour commencer, par exemple « Rez-de-chaussée ».
        </p>
      ) : (
        levels.map((level) => {
          const levelRooms = rooms.filter((r) => r.levelId === level.id)
          return (
            <section key={level.id} className="mt-6 border-t border-encre pt-4" aria-labelledby={`level-${level.id}`}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h3 id={`level-${level.id}`}>{level.name}</h3>
                  <p className="text-sm text-doux">
                    {levelRooms.length} {levelRooms.length > 1 ? 'pièces' : 'pièce'}, <span className="num">{formatQty(totalFloorArea(levelRooms), 'm2')}</span>
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button variant="secondary" onClick={() => setRoomModal({ levelId: level.id })}>
                    <Plus size={16} aria-hidden /> Ajouter une pièce
                  </Button>
                  <Button variant="quiet" onClick={() => setLevelModal({ level })}>
                    Renommer
                  </Button>
                  {levelRooms.length === 0 && (
                    <Button variant="quiet" className="text-brique" onClick={() => setLevelToDelete(level)}>
                      Supprimer
                    </Button>
                  )}
                </div>
              </div>
              <div className="mt-3 border border-trait">
                <DataTable
                  caption={`Pièces du niveau ${level.name}`}
                  rows={levelRooms}
                  columns={columns((room) => setRoomModal({ levelId: level.id, room }))}
                  getRowKey={(r) => r.id}
                  empty="Aucune pièce dans ce niveau."
                />
              </div>
              {can('consulter', 'metre') && (
                <p className="mt-3">
                  <Link to={`/projets/${project.id}/niveaux/${level.id}/plan`} className="text-sm font-semibold underline">Ouvrir l’éditeur de plan de ce niveau</Link>
                </p>
              )}
              <details className="mt-3 border border-trait">
                <summary className="cursor-pointer p-3 text-sm font-semibold">Plan schématique du niveau</summary>
                <LevelPlan level={level} rooms={levelRooms} />
              </details>
            </section>
          )
        })
      )}

      <LevelFormModal
        open={levelModal !== null}
        onOpenChange={(o) => !o && setLevelModal(null)}
        projectId={project.id}
        level={levelModal?.level}
        onSaved={(m) => {
          show(m)
          reload()
        }}
      />

      <RoomFormModal
        open={roomModal !== null}
        onOpenChange={(o) => !o && setRoomModal(null)}
        projectId={project.id}
        levels={levels}
        levelId={roomModal?.levelId ?? levels[0]?.id ?? ''}
        room={roomModal?.room}
        onSaved={(r) => {
          show(`Pièce « ${r.name} » enregistrée.`)
          reload()
        }}
        onRequestDelete={(r) => {
          setRoomModal(null)
          setRoomToDelete(r)
        }}
      />

      <Modal
        open={roomToDelete !== null || levelToDelete !== null}
        onOpenChange={(o) => {
          if (!o) {
            setRoomToDelete(null)
            setLevelToDelete(null)
            setActionError(undefined)
          }
        }}
        title={roomToDelete ? 'Supprimer cette pièce ?' : 'Supprimer ce niveau ?'}
        description={
          roomToDelete
            ? `« ${roomToDelete.name} » et ses dimensions seront supprimées. Cette action est irréversible.`
            : `« ${levelToDelete?.name} » sera supprimé. Cette action est irréversible.`
        }
        footer={
          <>
            <Button
              variant="quiet"
              onClick={() => {
                setRoomToDelete(null)
                setLevelToDelete(null)
                setActionError(undefined)
              }}
            >
              Annuler
            </Button>
            <Button variant="danger" loading={busy} onClick={confirmDelete}>
              Supprimer
            </Button>
          </>
        }
      >
        {actionError && (
          <p role="alert" className="field-error">
            {actionError}
          </p>
        )}
      </Modal>
    </Panel>
  )
}