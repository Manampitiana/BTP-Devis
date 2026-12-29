import { useState } from 'react'
import { Button, Modal } from '../../components/ui'
import { useAsyncData } from '../../hooks/useAsyncData'
import { api, downloadFile, isApiMode } from '../../services/api/httpClient'

interface Attached {
  id: string
  name: string
  size: number
  uploadedBy: string
}

interface Props {
  /** Chemin de l'API, par exemple /expenses/{id}/files. */
  base: string
  label: string
  title: string
  canAdd: boolean
  canRemove: boolean
}

const message = (e: unknown) => (e instanceof Error ? e.message : 'L’opération a échoué. Réessayez.')

/** Bouton ouvrant les fichiers d'une dépense ou d'un paiement. Disponible avec le serveur uniquement. */
export function FilesButton(props: Props) {
  const [open, setOpen] = useState(false)
  if (!isApiMode) return null
  return (
    <>
      <Button variant="quiet" onClick={() => setOpen(true)}>
        {props.label}
      </Button>
      <Modal open={open} onOpenChange={setOpen} title={props.title} description="PDF, JPG ou PNG, 10 Mo au plus.">
        {open && <Files {...props} />}
      </Modal>
    </>
  )
}

function Files({ base, canAdd, canRemove }: Props) {
  const { data, loading, error: loadError, reload } = useAsyncData(() => api.get<{ data: Attached[] }>(base), [base])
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

  function add(file: File | undefined) {
    if (!file) return
    if (file.size > 10 * 1024 * 1024) return setError('Le fichier dépasse 10 Mo.')
    void run(async () => {
      const body = new FormData()
      body.append('file', file)
      await api.post(base, body)
      reload()
    })
  }

  function download(f: Attached) {
    void run(async () => {
      const url = URL.createObjectURL(await downloadFile(`${base}/${f.id}`))
      const link = document.createElement('a')
      link.href = url
      link.download = f.name
      link.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    })
  }

  return (
    <div className="space-y-4 text-left">
      {canAdd && (
        <label className="block text-sm font-medium">
          Ajouter un fichier
          <input
            type="file"
            accept=".pdf,.jpg,.jpeg,.png"
            disabled={busy}
            className="mt-1 block text-sm"
            onChange={(e) => {
              add(e.target.files?.[0])
              e.target.value = ''
            }}
          />
        </label>
      )}
      {(error || loadError) && (
        <p role="alert" className="field-error">
          {error ?? loadError}
        </p>
      )}
      {loading && !data ? (
        <p className="text-sm text-doux">Chargement…</p>
      ) : files.length === 0 ? (
        <p className="text-sm text-doux">Aucun fichier.</p>
      ) : (
        <ul className="divide-y divide-trait">
          {files.map((f) => (
            <li key={f.id} className="py-3">
              <p className="break-all text-sm font-medium">{f.name}</p>
              <p className="text-xs text-doux">Ajouté par {f.uploadedBy}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                <Button variant="secondary" disabled={busy} onClick={() => download(f)}>
                  Télécharger
                </Button>
                {canRemove && (
                  <Button
                    variant="secondary"
                    disabled={busy}
                    onClick={() => {
                      // Deux clics : le premier demande confirmation.
                      if (toDelete !== f.id) return setToDelete(f.id)
                      void run(async () => {
                        await api.delete(`${base}/${f.id}`)
                        reload()
                      })
                    }}
                  >
                    {toDelete === f.id ? 'Confirmer la suppression' : 'Supprimer'}
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}