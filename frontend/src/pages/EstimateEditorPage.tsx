import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { PageHeader } from '../components/layout'
import { Button, Notice, Panel } from '../components/ui'
import { EstimateEditor } from '../features/estimates/EstimateEditor'
import { useAsyncData } from '../hooks/useAsyncData'
import { useNotice } from '../hooks/useNotice'
import { latestVersion } from '../lib/estimates'
import { estimatesService } from '../services/estimates'
import { projectsService } from '../services/projects'

export default function EstimateEditorPage() {
  const { estimateId = '' } = useParams()
  const estimate = useAsyncData(() => estimatesService.get(estimateId), [estimateId])
  const project = useAsyncData(
    () => (estimate.data ? projectsService.get(estimate.data.projectId) : Promise.resolve(null)),
    [estimate.data?.projectId],
  )
  const [selected, setSelected] = useState<string>()
  const { message, show } = useNotice()

  if (estimate.error) {
    return (
      <Panel className="p-6">
        <p className="text-sm font-medium text-brique">Le devis n’a pas pu être chargé : {estimate.error}</p>
        <Button variant="secondary" className="mt-3" onClick={estimate.reload}>
          Réessayer
        </Button>
      </Panel>
    )
  }
  if (estimate.data === undefined && estimate.loading) return <p className="text-sm text-doux">Chargement du devis…</p>

  const data = estimate.data
  if (!data) {
    return (
      <Panel className="p-6">
        <h1 className="text-xl md:text-3xl">Devis introuvable</h1>
        <p className="mt-2 text-sm text-doux">Ce devis n’existe pas ou a été retiré.</p>
        <Link to="/devis" className="btn-primary mt-4">
          Retour aux devis
        </Link>
      </Panel>
    )
  }

  const version = data.versions.find((v) => v.id === selected) ?? latestVersion(data)

  return (
    <>
      <PageHeader title={data.number} description={`${data.title}, version ${version.number}`} />
      {message && <Notice>{message}</Notice>}
      <EstimateEditor
        estimate={data}
        version={version}
        project={project.data}
        onSelectVersion={setSelected}
        onChanged={estimate.reload}
        notify={show}
      />
    </>
  )
}