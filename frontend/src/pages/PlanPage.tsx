import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import { PageHeader } from '../components/layout'
import { Alert } from '../components/ui'
import { PlanEditor } from '../features/plan/PlanEditor'
import { useAsyncData } from '../hooks/useAsyncData'
import { isUpperLevel, startingPlan } from '../lib/planStart'
import { plansService } from '../services/plans'
import { projectsService } from '../services/projects'
import { structureService } from '../services/structure'

export default function PlanPage() {
  const { projectId = '', levelId = '' } = useParams()
  const [version, setVersion] = useState(0)
  const { data, loading, error } = useAsyncData(async () => {
    const [project, structure, plan] = await Promise.all([projectsService.get(projectId), structureService.load(projectId), plansService.get(levelId)])
    return { project, structure, plan }
  }, [projectId, levelId, version])

  if (loading && !data) return <p className="text-doux" role="status">Chargement du plan…</p>
  if (error) return <Alert tone="erreur">{error}</Alert>
  const level = data?.structure.levels.find((l) => l.id === levelId)
  if (!data || !level) return <Alert tone="erreur">Niveau introuvable dans ce projet.</Alert>

  const rooms = data.structure.rooms.filter((r) => r.levelId === level.id)
  const saved = data.plan.exists && data.plan.document !== null
  // Pas encore de plan : il est généré à partir des pièces du niveau (rien n'est enregistré avant que l'on le décide).
  const auto = saved ? null : startingPlan(rooms.map((r) => ({ id: r.id, name: r.name, length: r.length, width: r.width, height: r.height })), { upper: isUpperLevel(level.name) })
  const doc = saved ? data.plan.document! : auto!.doc

  return (
    <div>
      <PageHeader
        title={`Plan du niveau ${level.name}`}
        description={`${data.project?.name ?? 'Projet'} : dessinez les murs, les pièces et les ouvertures ; le métré est calculé à partir du plan.`}
        actions={<Link to={`/projets/${projectId}`} className="inline-flex items-center gap-1 text-sm underline"><ArrowLeft size={14} aria-hidden /> Retour au projet</Link>}
      />
      <PlanEditor
        key={`${levelId}-${data.plan.revision}-${version}`}
        level={level}
        projectName={data.project?.name}
        rooms={rooms}
        initialDoc={doc}
        server={data.plan}
        draft={!saved}
        skipped={auto?.skipped ?? []}
        adjusted={auto?.adjusted ?? false}
        otherLevels={data.structure.levels.filter((l) => l.id !== level.id)}
        projectRooms={data.structure.rooms}
        onReload={() => setVersion((v) => v + 1)}
      />
    </div>
  )
}