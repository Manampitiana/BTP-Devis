import { useState } from 'react'
import { DataTable, type Column } from '../components/data'
import { PageHeader } from '../components/layout'
import { Button, Field, Panel } from '../components/ui'
import { SettingsTabs } from '../features/settings/SettingsTabs'
import { useAsyncData } from '../hooks/useAsyncData'
import { auditService } from '../services/audit'
import type { AuditEvent } from '../types/auth'

const dateTime = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'short', timeStyle: 'short' })
const normalize = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

export default function AuditPage() {
  const { data, error, reload } = useAsyncData(() => auditService.list(), [])
  const [search, setSearch] = useState('')

  const needle = normalize(search.trim())
  const rows = (data ?? []).filter((e) => !needle || [e.userName, e.label, e.target, e.action].some((v) => v && normalize(v).includes(needle)))

  const columns: Column<AuditEvent>[] = [
    { key: 'at', header: 'Date et heure', primary: true, cell: (e) => <span className="num whitespace-nowrap">{dateTime.format(new Date(e.at))}</span> },
    { key: 'user', header: 'Utilisateur', cell: (e) => e.userName },
    { key: 'label', header: 'Action', cell: (e) => e.label },
    { key: 'target', header: 'Objet', cell: (e) => (e.target ? <span className="num text-sm">{e.target}</span> : <span className="text-doux">—</span>) },
  ]

  return (
    <>
      <PageHeader title="Paramètres" description="Journal des connexions et des actions sensibles. Aucun mot de passe n’y est enregistré." />
      <SettingsTabs />

      <div className="mb-4">
        <Field label="Rechercher" type="search" placeholder="Utilisateur, action ou objet" value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>

      <Panel cote className="min-h-32">
        {error ? (
          <div className="p-6">
            <p className="text-sm font-medium text-brique">Le journal n’a pas pu être chargé : {error}</p>
            <Button variant="secondary" className="mt-3" onClick={reload}>
              Réessayer
            </Button>
          </div>
        ) : !data ? (
          <p className="p-6 text-sm text-doux">Chargement du journal…</p>
        ) : (
          <>
            <p className="border-b border-trait px-4 py-2 text-xs text-doux">
              {rows.length} {rows.length > 1 ? 'événements' : 'événement'}
            </p>
            <DataTable caption="Journal d’audit" rows={rows} columns={columns} getRowKey={(e) => e.id} empty="Aucun événement." />
          </>
        )}
      </Panel>
    </>
  )
}