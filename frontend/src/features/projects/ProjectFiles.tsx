import { useState, type FormEvent } from 'react'
import { Button, Panel, Select } from '../../components/ui'
import { useAuth } from '../../contexts/AuthContext'
import { useAsyncData } from '../../hooks/useAsyncData'
import { formatDate } from '../../lib/dates'
import { api, downloadFile, isApiMode } from '../../services/api/httpClient'

interface ProjectFile {
  id: string
  name: string
  category: 'plan' | 'photo' | 'autre'
  size: number
  uploadedBy: string
  createdAt: string
}

const CATEGORIES = [
  { value: 'plan', label: 'Plan' },
  { value: 'photo', label: 'Photo' },
  { value: 'autre', label: 'Autre document' },
]
const MAX_BYTES = 10 * 1024 * 1024

const formatSize = (bytes: number) =>
  bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} Ko` : `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} Mo`

const message = (e: unknown) => (e instanceof Error ? e.message : 'L’opération a échoué. Réessayez.')

/** Fichiers joints au projet : plans, photos, autres documents. Disponible avec le serveur uniquement. */
export function ProjectFiles({ projectId }: { projectId: string }) {
  const { user, can } = useAuth()
  if (!isApiMode || user?.role === 'client') return null
  return <Files projectId={projectId} canEdit={can('modifier', 'projects')} />
}

function Files({ projectId, canEdit }: { projectId: string; canEdit: boolean }) {
  const base = `/projects/${projectId}/files`
  const { data, loading, error: loadError, reload } = useAsyncData(() => api.get<{ data: ProjectFile[] }>(base), [projectId])
  const [file, setFile] = useState<File>()
  const [category, setCategory] = useState('plan')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  const [toDelete, setToDelete] = useState<string>()
  const files = data?.data ?? []

  async function run(action: () => Promise<void>) {
    setBusy(true)
    setError(undefined)
    try {
      await action()
    } catch (e) {
      setError(message(e))
    } finally {
      setBusy(false)
    }
  }

  function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    if (!file) return setError('Choisissez un fichier.')
    if (file.size > MAX_BYTES) return setError('Le fichier dépasse 10 Mo.')
    void run(async () => {
      const body = new FormData()
      body.append('file', file)
      body.append('category', category)
      await api.post(base, body)
      setFile(undefined)
      form.reset()
      reload()
    })
  }

  function download(f: ProjectFile) {
    void run(async () => {
      const url = URL.createObjectURL(await downloadFile(`${base}/${f.id}`))
      const link = document.createElement('a')
      link.href = url
      link.download = f.name
      link.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    })
  }

  function remove(f: ProjectFile) {
    void run(async () => {
      await api.delete(`${base}/${f.id}`)
      setToDelete(undefined)
      reload()
    })
  }

  return (
    <Panel className="p-5 md:col-span-2">
      <h2 className="mb-2 text-xl">Fichiers joints</h2>

      {canEdit && (
        <form onSubmit={send} className="mb-4 flex flex-wrap items-end gap-3">
          <div>
            <label htmlFor="project-file" className="mb-1 block text-sm font-medium">
              Fichier (PDF, JPG ou PNG, 10 Mo au plus)
            </label>
            <input id="project-file" type="file" accept=".pdf,.jpg,.jpeg,.png" className="block text-sm" onChange={(e) => setFile(e.target.files?.[0])} />
          </div>
          <div className="w-full sm:w-52">
            <Select label="Type" value={category} onValueChange={setCategory} options={CATEGORIES} />
          </div>
          <Button type="submit" loading={busy}>
            Ajouter
          </Button>
        </form>
      )}

      {(error || loadError) && (
        <p role="alert" className="field-error mb-2">
          {error ?? loadError}
        </p>
      )}

      {loading && !data ? (
        <p className="text-sm text-doux">Chargement…</p>
      ) : files.length === 0 ? (
        <p className="text-sm text-doux">Aucun fichier joint.</p>
      ) : (
        <ul className="divide-y divide-trait">
          {files.map((f) => (
            <li key={f.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
              <div className="min-w-0">
                <p className="break-all text-sm font-medium">{f.name}</p>
                <p className="text-xs text-doux">
                  {CATEGORIES.find((c) => c.value === f.category)?.label}, {formatSize(f.size)}, ajouté le {formatDate(f.createdAt.slice(0, 10))} par {f.uploadedBy}
                </p>
              </div>
              <div className="flex gap-2">
                <Button variant="secondary" disabled={busy} onClick={() => download(f)}>
                  Télécharger
                </Button>
                {canEdit &&
                  (toDelete === f.id ? (
                    <>
                      <Button variant="secondary" disabled={busy} onClick={() => remove(f)}>
                        Confirmer la suppression
                      </Button>
                      <Button variant="secondary" onClick={() => setToDelete(undefined)}>
                        Garder
                      </Button>
                    </>
                  ) : (
                    <Button variant="secondary" disabled={busy} onClick={() => setToDelete(f.id)}>
                      Supprimer
                    </Button>
                  ))}
              </div>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  )
}