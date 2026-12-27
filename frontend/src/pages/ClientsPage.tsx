import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Plus } from 'lucide-react'
import { DataTable, type Column } from '../components/data'
import { PageHeader } from '../components/layout'
import { Button, Field, Notice, Panel, Select, Stamp, type SelectOption } from '../components/ui'
import { ClientFormModal } from '../features/clients/ClientFormModal'
import { CLIENT_TYPE_LABEL } from '../features/clients/schema'
import { useAsyncData } from '../hooks/useAsyncData'
import { useNotice } from '../hooks/useNotice'
import { clientsService } from '../services/clients'
import type { Client, ClientType } from '../types/client'

const TYPE_FILTER: readonly SelectOption[] = [
  { value: 'all', label: 'Tous les types' },
  { value: 'particulier', label: 'Particuliers' },
  { value: 'entreprise', label: 'Entreprises' },
]

const COLUMNS: Column<Client>[] = [
  {
    key: 'name',
    header: 'Client',
    primary: true,
    cell: (c) => (
      <>
        <Link to={`/clients/${c.id}`} className="font-semibold hover:underline">
          {c.name}
        </Link>
        {c.contactName && <span className="block text-xs font-normal text-doux">{c.contactName}</span>}
      </>
    ),
  },
  { key: 'type', header: 'Type', cell: (c) => <Stamp>{CLIENT_TYPE_LABEL[c.type]}</Stamp> },
  {
    key: 'contact',
    header: 'Contact',
    cell: (c) => (
      <span className="block text-sm">
        {c.phone && <span className="num block">{c.phone}</span>}
        {c.email && <span className="block text-doux">{c.email}</span>}
      </span>
    ),
  },
  {
    key: 'status',
    header: 'Statut',
    cell: (c) => (
      <span className="flex flex-wrap gap-1">
        {c.archived && <Stamp tone="erreur">Archivé</Stamp>}
        {c.isDemo && <Stamp>Démonstration</Stamp>}
      </span>
    ),
  },
]

export default function ClientsPage() {
  const [search, setSearch] = useState('')
  const [type, setType] = useState('all')
  const [showArchived, setShowArchived] = useState(false)
  const [createOpen, setCreateOpen] = useState(false)
  const { message, show } = useNotice()

  const { data, loading, error, reload } = useAsyncData(
    () =>
      clientsService.list({
        search,
        type: type === 'all' ? undefined : (type as ClientType),
        includeArchived: showArchived,
      }),
    [search, type, showArchived],
  )

  const count = data?.length ?? 0

  return (
    <>
      <PageHeader
        title="Clients"
        actionsRequire={{ action: 'creer', resource: 'clients' }}
        description="Particuliers et entreprises, avec leurs adresses et leur historique."
        actions={
          <Button onClick={() => setCreateOpen(true)}>
            <Plus size={16} aria-hidden /> Nouveau client
          </Button>
        }
      />

      {message && <Notice>{message}</Notice>}

      <div className="mb-4 grid gap-4 md:grid-cols-[1fr_14rem]">
        <Field
          label="Rechercher"
          type="search"
          placeholder="Nom, contact, e-mail ou téléphone"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <Select label="Type" value={type} onValueChange={setType} options={TYPE_FILTER} />
      </div>

      <label className="mb-4 flex min-h-touch items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={showArchived}
          onChange={(e) => setShowArchived(e.target.checked)}
          className="h-4 w-4 accent-chantier"
        />
        Afficher les clients archivés
      </label>

      <Panel className="min-h-32" cote>
        <div aria-busy={loading} aria-live="polite">
          {error ? (
            <div className="p-6">
              <p className="text-sm font-medium text-brique">La liste n’a pas pu être chargée : {error}</p>
              <Button variant="secondary" className="mt-3" onClick={reload}>
                Réessayer
              </Button>
            </div>
          ) : !data ? (
            <p className="p-6 text-sm text-doux">Chargement des clients…</p>
          ) : (
            <>
              <p className="border-b border-trait px-4 py-2 text-xs text-doux">
                {count} {count > 1 ? 'clients' : 'client'}
              </p>
              <DataTable
                caption="Liste des clients"
                rows={data}
                columns={COLUMNS}
                getRowKey={(c) => c.id}
                empty={search || type !== 'all' ? 'Aucun client ne correspond à ces critères.' : 'Aucun client pour le moment. Créez le premier avec « Nouveau client ».'}
              />
            </>
          )}
        </div>
      </Panel>

      <ClientFormModal
        open={createOpen}
        onOpenChange={setCreateOpen}
        onSaved={(c) => {
          show(`Client « ${c.name} » créé.`)
          reload()
        }}
      />
    </>
  )
}