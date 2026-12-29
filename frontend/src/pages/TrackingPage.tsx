import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, Pencil, Plus } from 'lucide-react'
import { DataTable, MoneyCell, type Column } from '../components/data'
import { PageHeader } from '../components/layout'
import { Alert, Button, Modal, Notice, Panel, Stamp } from '../components/ui'
import { COST_CATEGORY_LABEL } from '../features/estimates/schema'
import { ExpenseFormModal } from '../features/expenses/ExpenseFormModal'
import { FilesButton } from '../features/files/FilesButton'
import { useAuth } from '../contexts/AuthContext'
import { useAsyncData } from '../hooks/useAsyncData'
import { useNotice } from '../hooks/useNotice'
import { formatDate } from '../lib/dates'
import { formatAr } from '../lib/money'
import { ALERT_THRESHOLD_PCT, budgetSource, compareByCategory, compareByLot, computeMargins, type TrackingRow, type TrackingState } from '../lib/tracking'
import { estimatesService } from '../services/estimates'
import { expensesService } from '../services/expenses'
import { projectsService } from '../services/projects'
import type { CostCategory } from '../lib/money'
import type { Expense } from '../types/expense'

const pct = (n?: number) => (n === undefined ? '—' : `${String(n).replace('.', ',')} %`)

function StateStamp({ state }: { state: TrackingState }) {
  if (state === 'ok') return <Stamp tone="ok">Dans le budget</Stamp>
  if (state === 'proche') return <Stamp tone="verif">Proche du plafond</Stamp>
  if (state === 'depasse') return <Stamp tone="erreur">Dépassement</Stamp>
  return <Stamp tone="erreur">Hors budget</Stamp>
}

export default function TrackingPage() {
  const { projectId = '' } = useParams()
  const { can } = useAuth()
  const project = useAsyncData(() => projectsService.get(projectId), [projectId])
  const estimates = useAsyncData(() => estimatesService.list(), [])
  const expenses = useAsyncData(() => expensesService.list(projectId), [projectId])

  const [modal, setModal] = useState<{ expense?: Expense } | null>(null)
  const [toDelete, setToDelete] = useState<Expense | null>(null)
  const [busy, setBusy] = useState(false)
  const { message, show } = useNotice()

  const failed = project.error ?? estimates.error ?? expenses.error
  if (failed) {
    return (
      <Panel className="p-6">
        <p className="text-sm font-medium text-brique">Le suivi n’a pas pu être chargé : {failed}</p>
        <Button
          variant="secondary"
          className="mt-3"
          onClick={() => {
            project.reload()
            estimates.reload()
            expenses.reload()
          }}
        >
          Réessayer
        </Button>
      </Panel>
    )
  }

  if (project.data === null) {
    return (
      <Panel className="p-6">
        <h1 className="text-xl md:text-3xl">Projet introuvable</h1>
        <Link to="/projets" className="btn-primary mt-4">
          Retour aux projets
        </Link>
      </Panel>
    )
  }
  if (!project.data || !estimates.data || !expenses.data) return <p className="text-sm text-doux">Chargement du suivi…</p>

  const list = expenses.data
  const source = budgetSource(estimates.data, projectId)
  const version = source?.version
  const byCategory = compareByCategory(version, list)
  const byLot = compareByLot(version, list)
  const m = computeMargins(version, list)
  const issues = byCategory.filter((r) => r.state === 'depasse' || r.state === 'hors_budget').length
  const lots = version?.sections.map((s) => s.name) ?? []

  async function confirmDelete() {
    if (!toDelete) return
    setBusy(true)
    try {
      await expensesService.remove(toDelete.id)
      show('Dépense supprimée.')
      setToDelete(null)
      expenses.reload()
    } finally {
      setBusy(false)
    }
  }

  async function markPaid(e: Expense) {
    setBusy(true)
    try {
      const { id: _id, recordedBy: _by, recordedAt: _at, isDemo: _demo, ...input } = e
      await expensesService.update(e.id, { ...input, state: 'depense' })
      show('Dépense marquée comme payée.')
      expenses.reload()
    } finally {
      setBusy(false)
    }
  }

  const compareColumns = (labelOf: (key: string) => string, header: string): Column<TrackingRow>[] => [
    { key: 'label', header, primary: true, cell: (r) => labelOf(r.key) },
    { key: 'budget', header: 'Budget', align: 'right', cell: (r) => <MoneyCell value={r.budget} /> },
    { key: 'engaged', header: 'Engagé', align: 'right', cell: (r) => <MoneyCell value={r.engaged} /> },
    { key: 'spent', header: 'Dépensé', align: 'right', cell: (r) => <MoneyCell value={r.spent} /> },
    {
      key: 'remaining',
      header: 'Reste',
      align: 'right',
      cell: (r) => (
        <span className={r.remaining < 0 ? 'text-brique' : undefined}>
          <MoneyCell value={r.remaining} strong />
        </span>
      ),
    },
    { key: 'used', header: 'Consommé', align: 'right', cell: (r) => <span className="num">{pct(r.usedPct)}</span> },
    { key: 'state', header: 'État', cell: (r) => <StateStamp state={r.state} /> },
  ]

  const expenseColumns: Column<Expense>[] = [
    { key: 'date', header: 'Date', primary: true, cell: (e) => formatDate(e.date) },
    {
      key: 'label',
      header: 'Dépense',
      cell: (e) => (
        <>
          {e.label}
          <span className="block text-xs text-doux">
            {[e.supplier, e.reference].filter(Boolean).join(', ')}
            {e.note ? `${e.supplier || e.reference ? '. ' : ''}${e.note}` : ''}
          </span>
        </>
      ),
    },
    { key: 'category', header: 'Catégorie', cell: (e) => COST_CATEGORY_LABEL[e.category as CostCategory] },
    { key: 'lot', header: 'Lot', cell: (e) => e.lot ?? <span className="text-doux">Hors lot</span> },
    {
      key: 'state',
      header: 'État',
      cell: (e) => (
        <span className="flex flex-wrap gap-1">
          {e.state === 'engage' ? <Stamp tone="verif">Engagé</Stamp> : <Stamp tone="ok">Dépensé</Stamp>}
          {e.isDemo && <Stamp>Démonstration</Stamp>}
        </span>
      ),
    },
    { key: 'amount', header: 'Montant', align: 'right', cell: (e) => <MoneyCell value={e.amount} strong /> },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      cell: (e) => (
        <span className="flex flex-wrap justify-end gap-1">
          {e.state === 'engage' && (
            <Button variant="quiet" loading={busy} onClick={() => markPaid(e)}>
              Marquer payé
            </Button>
          )}
          <FilesButton
            base={`/expenses/${e.id}/files`}
            label="Justificatif"
            title={`Justificatifs : ${e.label}`}
            canAdd={can('modifier', 'expenses')}
            canRemove={can('modifier', 'expenses')}
          />
          <Button variant="quiet" onClick={() => setModal({ expense: e })} aria-label={`Modifier ${e.label}`}>
            <Pencil size={16} aria-hidden /> Modifier
          </Button>
        </span>
      ),
    },
  ]

  const stats = [
    { label: 'Revenu prévu (hors taxe)', value: formatAr(m.revenue), hint: 'Sous-total du devis après remise' },
    { label: 'Budget (coût direct)', value: formatAr(m.budgetCost), hint: 'Total des lignes du devis' },
    { label: 'Marge prévisionnelle', value: formatAr(m.plannedMargin), hint: pct(m.plannedMarginPct) },
    { label: 'Engagé', value: formatAr(m.engaged), hint: 'Commandé, pas encore payé' },
    { label: 'Dépensé', value: formatAr(m.spent), hint: 'Argent sorti' },
    { label: 'Marge réelle à date', value: formatAr(m.actualMargin), hint: `${pct(m.actualMarginPct)}, après engagé : ${formatAr(m.forecastMargin)}` },
  ]

  return (
    <>
      <Link to={`/projets/${projectId}`} className="mb-4 inline-flex min-h-touch items-center gap-1 text-sm text-doux hover:text-encre">
        <ArrowLeft size={16} aria-hidden /> Retour à la fiche projet
      </Link>

      <PageHeader
        title="Suivi réel"
        actionsRequire={{ action: 'creer', resource: 'expenses' }}
        description={`${project.data.reference}, ${project.data.name}`}
        actions={
          <Button onClick={() => setModal({})}>
            <Plus size={16} aria-hidden /> Nouvelle dépense
          </Button>
        }
      />

      {message && <Notice>{message}</Notice>}
      {!source && (
        <Alert>Aucun devis accepté pour ce projet : le budget de référence est vide. Les dépenses sont listées sans comparaison.</Alert>
      )}
      {source && (
        <p className="mb-4 text-sm text-doux">
          Budget de référence : devis <span className="num">{source.estimate.number}</span>, version {source.version.number}.
        </p>
      )}
      {issues > 0 && <Alert tone="erreur">{issues} {issues > 1 ? 'catégories dépassent' : 'catégorie dépasse'} le budget du devis.</Alert>}

      <Panel cote className="mb-6 grid gap-px bg-trait sm:grid-cols-2 lg:grid-cols-3">
        {stats.map((s) => (
          <div key={s.label} className="bg-blanc p-4">
            <p className="text-xs text-doux">{s.label}</p>
            <p className="num mt-1 text-xl font-semibold">{s.value}</p>
            <p className="mt-0.5 text-xs text-doux">{s.hint}</p>
          </div>
        ))}
      </Panel>
      <p className="mb-6 text-xs text-doux">
        La marge réelle n’a de sens que si tous les coûts sont saisis. L’alerte « proche du plafond » se déclenche à {ALERT_THRESHOLD_PCT} % du budget.
      </p>

      <div className="space-y-6">
        <Panel as="section" cote>
          <h2 className="p-5 pb-3 text-xl">Budget par catégorie</h2>
          <DataTable
            caption="Budget, engagé et dépensé par catégorie"
            rows={byCategory}
            columns={compareColumns((k) => COST_CATEGORY_LABEL[k as CostCategory], 'Catégorie')}
            getRowKey={(r) => r.key}
            empty="Aucun budget ni dépense pour ce projet."
          />
        </Panel>

        <Panel as="section" cote>
          <h2 className="p-5 pb-3 text-xl">Budget par lot</h2>
          <DataTable
            caption="Budget, engagé et dépensé par lot"
            rows={byLot}
            columns={compareColumns((k) => k, 'Lot')}
            getRowKey={(r) => r.key}
            empty="Aucun lot : le projet n’a pas de devis accepté."
          />
        </Panel>

        <Panel as="section" cote>
          <h2 className="p-5 pb-3 text-xl">Dépenses</h2>
          <DataTable
            caption="Dépenses du projet"
            rows={list}
            columns={expenseColumns}
            getRowKey={(e) => e.id}
            empty="Aucune dépense. Ajoutez la première avec « Nouvelle dépense »."
          />
        </Panel>
      </div>

      <ExpenseFormModal
        open={modal !== null}
        onOpenChange={(o) => !o && setModal(null)}
        projectId={projectId}
        lots={lots}
        expense={modal?.expense}
        onSaved={() => {
          show('Dépense enregistrée.')
          expenses.reload()
        }}
        onRequestDelete={(e) => {
          setModal(null)
          setToDelete(e)
        }}
      />

      <Modal
        open={toDelete !== null}
        onOpenChange={(o) => !o && setToDelete(null)}
        title="Supprimer cette dépense ?"
        description={toDelete ? `« ${toDelete.label} » sera retirée du suivi. Cette action est irréversible.` : undefined}
        footer={
          <>
            <Button variant="quiet" onClick={() => setToDelete(null)}>
              Annuler
            </Button>
            <Button variant="danger" loading={busy} onClick={confirmDelete}>
              Supprimer
            </Button>
          </>
        }
      />
    </>
  )
}