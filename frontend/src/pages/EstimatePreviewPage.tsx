import { useEffect } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { ArrowLeft, FileSpreadsheet, Printer } from 'lucide-react'
import { Button, Panel, Select } from '../components/ui'
import { useAuth } from '../contexts/AuthContext'
import { EstimateDocument } from '../features/estimates/EstimateDocument'
import { useAsyncData } from '../hooks/useAsyncData'
import { bpuSheets, dqeSheets, estimateSheets } from '../lib/estimateExport'
import { latestVersion } from '../lib/estimates'
import { buildXlsx } from '../lib/xlsx'
import { clientsService } from '../services/clients'
import { estimatesService } from '../services/estimates'
import { organizationService } from '../services/organization'
import { projectsService } from '../services/projects'

export default function EstimatePreviewPage() {
  const { estimateId = '' } = useParams()
  const [params, setParams] = useSearchParams()
  const { can } = useAuth()
  const estimate = useAsyncData(() => estimatesService.get(estimateId), [estimateId])
  const organization = useAsyncData(() => organizationService.get(), [])
  const project = useAsyncData(
    () => (estimate.data ? projectsService.get(estimate.data.projectId) : Promise.resolve(null)),
    [estimate.data?.projectId],
  )
  const client = useAsyncData(
    () => (project.data ? clientsService.get(project.data.clientId) : Promise.resolve(null)),
    [project.data?.clientId],
  )

  const data = estimate.data
  const version = data ? (data.versions.find((v) => v.id === params.get('version')) ?? latestVersion(data)) : undefined

  // Le nom du fichier PDF proposé par le navigateur reprend le titre de la page.
  useEffect(() => {
    if (!data || !version) return
    const previous = document.title
    document.title = `Devis ${data.number} v${version.number}`
    return () => {
      document.title = previous
    }
  }, [data, version])

  if (estimate.error || organization.error) {
    return (
      <Panel className="p-6">
        <p className="text-sm font-medium text-brique">L’aperçu n’a pas pu être chargé : {estimate.error ?? organization.error}</p>
        <Button
          variant="secondary"
          className="mt-3"
          onClick={() => {
            estimate.reload()
            organization.reload()
          }}
        >
          Réessayer
        </Button>
      </Panel>
    )
  }

  if (data === null) {
    return (
      <Panel className="p-6">
        <h1 className="text-xl md:text-3xl">Devis introuvable</h1>
        <Link to="/devis" className="btn-primary mt-4">
          Retour aux devis
        </Link>
      </Panel>
    )
  }

  if (!data || !version || !organization.data) return <p className="text-sm text-doux">Préparation de l’aperçu…</p>

  // Appelée après les gardes ci-dessus : devis, version et profil sont chargés.
  function exportExcel(build: typeof estimateSheets, prefix: string) {
    if (!data || !version || !organization.data) return
    const bytes = buildXlsx(build({ estimate: data, version, organization: organization.data, project: project.data, client: client.data }))
    const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }))
    const link = document.createElement('a')
    link.href = url
    link.download = `${prefix}-${data.number}-v${version.number}.xlsx`
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  return (
    <>
      <div className="mb-6 print:!hidden">
        <Link to={`/devis/${data.id}`} className="mb-4 inline-flex min-h-touch items-center gap-1 text-sm text-doux hover:text-encre">
          <ArrowLeft size={16} aria-hidden /> Retour au devis
        </Link>

        <Panel cote className="flex flex-wrap items-end justify-between gap-4 p-5">
          <div className="w-full sm:w-52">
            <Select
              label="Version affichée"
              value={version.id}
              onValueChange={(id) => setParams({ version: id })}
              options={data.versions.map((v) => ({ value: v.id, label: `Version ${v.number}` }))}
            />
          </div>
          <Button onClick={() => window.print()}>
            <Printer size={16} aria-hidden /> Imprimer ou enregistrer en PDF
          </Button>
          {can('exporter', 'estimates') &&
            (
              [
                ['Exporter en Excel', estimateSheets, 'Devis'],
                ['DQE', dqeSheets, 'DQE'],
                ['BPU', bpuSheets, 'BPU'],
              ] as const
            ).map(([label, build, prefix]) => (
              <Button key={prefix} variant="secondary" onClick={() => exportExcel(build, prefix)} disabled={project.loading || client.loading}>
                <FileSpreadsheet size={16} aria-hidden /> {label}
              </Button>
            ))}
          <p className="w-full text-xs text-doux">
            Dans la fenêtre d’impression, choisissez « Enregistrer au format PDF » comme destination. Le profil de l’entreprise se règle dans Paramètres.
          </p>
        </Panel>
      </div>

      <EstimateDocument estimate={data} version={version} project={project.data} client={client.data} organization={organization.data} />
    </>
  )
}