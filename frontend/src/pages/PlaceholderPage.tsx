import { PageHeader } from '../components/layout'
import { Panel } from '../components/ui'

/** Page d'attente d'un module : elle dit clairement ce qui viendra, sans simuler de données. */
export default function PlaceholderPage({ title, description }: { title: string; description: string }) {
  return (
    <>
      <PageHeader title={title} description={description} />
      <Panel className="p-6">
        <p className="text-sm text-doux">Ce module sera construit dans le lôt E.</p>
      </Panel>
    </>
  )
}