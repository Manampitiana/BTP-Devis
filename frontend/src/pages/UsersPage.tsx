import { useState } from 'react'
import { Plus } from 'lucide-react'
import { DataTable, type Column } from '../components/data'
import { PageHeader } from '../components/layout'
import { Alert, Button, Notice, Panel, Stamp } from '../components/ui'
import { useAuth } from '../contexts/AuthContext'
import { SettingsTabs } from '../features/settings/SettingsTabs'
import { TemporaryPasswordModal, type TemporaryPassword } from '../features/users/TemporaryPasswordModal'
import { UserFormModal } from '../features/users/UserFormModal'
import { useAsyncData } from '../hooks/useAsyncData'
import { useNotice } from '../hooks/useNotice'
import { ACTION_CODE, ACTION_LABEL, PERMISSIONS, RESOURCES, RESOURCE_LABEL, ROLE_LABEL, ROLES, type Action } from '../lib/permissions'
import { authService } from '../services/auth'
import type { User } from '../types/auth'

const dateTime = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'short', timeStyle: 'short' })
const ACTIONS: Action[] = ['consulter', 'creer', 'modifier', 'supprimer', 'valider', 'exporter', 'publier', 'administrer']

export default function UsersPage() {
  const { user: me } = useAuth()
  const { data, error, reload } = useAsyncData(() => authService.listUsers(), [])
  const [modal, setModal] = useState<{ user?: User } | null>(null)
  const [temporary, setTemporary] = useState<TemporaryPassword | null>(null)
  const [busyId, setBusyId] = useState<string>()
  const [actionError, setActionError] = useState<string>()
  const { message, show } = useNotice()

  async function toggle(u: User) {
    setBusyId(u.id)
    setActionError(undefined)
    try {
      await authService.setActive(u.id, !u.active)
      show(u.active ? `Compte de ${u.name} suspendu.` : `Compte de ${u.name} réactivé.`)
      reload()
    } catch (e) {
      setActionError(e instanceof Error ? e.message : 'L’action a échoué.')
    } finally {
      setBusyId(undefined)
    }
  }

  const columns: Column<User>[] = [
    {
      key: 'name',
      header: 'Utilisateur',
      primary: true,
      cell: (u) => (
        <>
          {u.name}
          {u.id === me?.id && <span className="ml-2 text-xs text-doux">(vous)</span>}
          <span className="num block text-xs font-normal text-doux">{u.email}</span>
        </>
      ),
    },
    { key: 'role', header: 'Profil', cell: (u) => <Stamp>{ROLE_LABEL[u.role]}</Stamp> },
    {
      key: 'status',
      header: 'Statut',
      cell: (u) => (
        <span className="flex flex-wrap gap-1">
          {u.active ? <Stamp tone="ok">Actif</Stamp> : <Stamp tone="erreur">Suspendu</Stamp>}
          {u.isDemo && <Stamp>Démonstration</Stamp>}
        </span>
      ),
    },
    { key: 'last', header: 'Dernière connexion', cell: (u) => (u.lastLoginAt ? dateTime.format(new Date(u.lastLoginAt)) : <span className="text-doux">Jamais</span>) },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      cell: (u) => (
        <span className="flex flex-wrap justify-end gap-1">
          <Button variant="quiet" onClick={() => setModal({ user: u })} aria-label={`Modifier ${u.name}`}>
            Modifier
          </Button>
          <Button variant="quiet" className={u.active ? 'text-brique' : undefined} loading={busyId === u.id} onClick={() => toggle(u)}>
            {u.active ? 'Suspendre' : 'Réactiver'}
          </Button>
        </span>
      ),
    },
  ]

  return (
    <>
      <PageHeader
        title="Paramètres"
        description="Comptes, profils et droits d’accès."
        actions={
          <Button onClick={() => setModal({})}>
            <Plus size={16} aria-hidden /> Inviter un utilisateur
          </Button>
        }
      />
      <SettingsTabs />

      {message && <Notice>{message}</Notice>}
      {actionError && <Alert tone="erreur">{actionError}</Alert>}

      <Panel cote className="mb-6 min-h-32">
        {error ? (
          <div className="p-6">
            <p className="text-sm font-medium text-brique">La liste n’a pas pu être chargée : {error}</p>
            <Button variant="secondary" className="mt-3" onClick={reload}>
              Réessayer
            </Button>
          </div>
        ) : !data ? (
          <p className="p-6 text-sm text-doux">Chargement des utilisateurs…</p>
        ) : (
          <DataTable caption="Utilisateurs" rows={data} columns={columns} getRowKey={(u) => u.id} />
        )}
      </Panel>

      <Panel as="section" className="p-5">
        <h2 className="mb-1 text-xl">Droits par profil</h2>
        <p className="mb-3 text-sm text-doux">
          Ces règles pilotent l’interface. Le serveur devra les appliquer à nouveau sur chaque requête : masquer un bouton ne protège pas une donnée.
        </p>
        <div className="overflow-x-auto">
          <table className="table-base min-w-[40rem]">
            <caption className="sr-only">Droits de chaque profil sur chaque ressource</caption>
            <thead>
              <tr>
                <th scope="col">Ressource</th>
                {ROLES.map((r) => (
                  <th key={r} scope="col" className="text-center">
                    {ROLE_LABEL[r]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {RESOURCES.map((res) => (
                <tr key={res}>
                  <th scope="row" className="text-left font-medium text-encre">
                    {RESOURCE_LABEL[res]}
                  </th>
                  {ROLES.map((r) => {
                    const granted = PERMISSIONS[r][res] ?? []
                    return (
                      <td key={r} className="num text-center text-xs">
                        {granted.length === 0 ? <span className="text-doux">—</span> : ACTIONS.filter((a) => granted.includes(a)).map((a) => ACTION_CODE[a]).join(' ')}
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-xs text-doux">{ACTIONS.map((a) => `${ACTION_CODE[a]} = ${ACTION_LABEL[a].toLowerCase()}`).join(', ')}.</p>
      </Panel>

      <UserFormModal
        open={modal !== null}
        onOpenChange={(o) => !o && setModal(null)}
        user={modal?.user}
        onSaved={(u) => {
          show(modal?.user ? `Compte de ${u.name} modifié.` : `Compte créé pour ${u.name}.`)
          if (u.temporaryPassword) setTemporary({ name: u.name, email: u.email, password: u.temporaryPassword })
          reload()
        }}
      />
      <TemporaryPasswordModal value={temporary} onClose={() => setTemporary(null)} />
    </>
  )
}