import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Download, FileText, Pencil, Plus, Receipt, Save } from 'lucide-react'
import { DataTable, MoneyCell, QtyCell, type Column } from '../../components/data'
import { Alert, Button, Modal, Panel, Select, Stamp, StatusStamp } from '../../components/ui'
import { formatDate } from '../../lib/dates'
import {
  addSection,
  allLines,
  canCreateVersion,
  checkBeforeSubmit,
  isEditable,
  isPastValidity,
  latestVersion,
  mergeSections,
  removeLine,
  removeSection,
  renameSection,
  sectionTotal,
  TRANSITIONS,
  upsertLine,
  versionTotals,
  type MetreImport,
} from '../../lib/estimates'
import { lineAmount } from '../../lib/money'
import { useAsyncData } from '../../hooks/useAsyncData'
import { estimatesService } from '../../services/estimates'
import { laborService } from '../../services/labor'
import type { Estimate, EstimateLine, EstimateSection, EstimateStatus, EstimateVersion } from '../../types/estimate'
import type { Project } from '../../types/project'
import { EstimateSummary } from './EstimateSummary'
import { loadMetreSections } from './importMetre'
import { LineModal } from './LineModal'
import { CompareModal } from './CompareModal'
import { COST_CATEGORY_LABEL } from './schema'
import { SectionModal } from './SectionModal'
import { useAuth } from '../../contexts/AuthContext'

interface EstimateEditorProps {
  estimate: Estimate
  version: EstimateVersion
  project?: Project | null
  /** Sans argument : revenir à la version courante. */
  onSelectVersion: (id?: string) => void
  onChanged: () => void
  notify: (message: string) => void
}

const ACTION_LABEL: Record<EstimateStatus, string> = {
  brouillon: 'Renvoyer en brouillon',
  en_validation: 'Soumettre à validation',
  envoye: 'Émettre au client',
  accepte: 'Marquer accepté',
  refuse: 'Marquer refusé',
  expire: 'Marquer expiré',
  annule: 'Annuler le devis',
}

const DONE_MESSAGE: Record<EstimateStatus, string> = {
  brouillon: 'Devis renvoyé en brouillon.',
  en_validation: 'Devis soumis à validation.',
  envoye: 'Devis émis : les prix et quantités sont figés.',
  accepte: 'Devis marqué accepté.',
  refuse: 'Devis marqué refusé.',
  expire: 'Devis marqué expiré.',
  annule: 'Devis annulé.',
}

const CONFIRM_TEXT: Partial<Record<EstimateStatus, string>> = {
  envoye: 'Les prix, quantités et conditions seront figés. Pour modifier ce devis, vous créerez une nouvelle version.',
  accepte: 'Le devis sera marqué comme accepté par le client.',
  refuse: 'Le devis sera marqué comme refusé par le client.',
  expire: 'Le devis sera marqué comme expiré.',
  annule: 'Cette action est définitive. Pour repartir de ce devis, créez une nouvelle version.',
}

export function EstimateEditor({ estimate, version, project, onSelectVersion, onChanged, notify }: EstimateEditorProps) {
  const { can } = useAuth()
  // Un devis n'est modifiable que s'il est en brouillon ET que le profil a le droit de le modifier.
  const editable = isEditable(version.status) && can('modifier', 'estimates')
  const [comparing, setComparing] = useState(false)
  const [draft, setDraft] = useState<EstimateVersion>(version)
  const [dirty, setDirty] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  const [lineModal, setLineModal] = useState<{ sectionId: string; line?: EstimateLine } | null>(null)
  const [sectionModal, setSectionModal] = useState<{ section?: EstimateSection } | null>(null)
  const [lineToDelete, setLineToDelete] = useState<EstimateLine | null>(null)
  const [sectionToDelete, setSectionToDelete] = useState<EstimateSection | null>(null)
  const [pending, setPending] = useState<EstimateStatus | null>(null)
  const [importInfo, setImportInfo] = useState<MetreImport | null>(null)
  const rates = useAsyncData(() => laborService.list(), [])

  // Quand la version est rechargée (après enregistrement, changement de version), on repart de ses données.
  useEffect(() => {
    setDraft(version)
    setDirty(false)
  }, [version])

  const edit = (fn: (v: EstimateVersion) => EstimateVersion) => {
    setDraft(fn)
    setDirty(true)
  }

  async function run(action: () => Promise<void>) {
    setBusy(true)
    setError(undefined)
    try {
      await action()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'L’action a échoué.')
    } finally {
      setBusy(false)
    }
  }

  const persist = () =>
    estimatesService.saveVersion(estimate.id, version.id, {
      sections: draft.sections,
      params: draft.params,
      validUntil: draft.validUntil,
      paymentTerms: draft.paymentTerms,
      exclusions: draft.exclusions,
    })

  const save = () =>
    run(async () => {
      await persist()
      setDirty(false)
      notify('Devis enregistré.')
      onChanged()
    })

  const changeStatus = (to: EstimateStatus) =>
    run(async () => {
      setPending(null)
      if (editable && dirty) await persist()
      await estimatesService.setStatus(estimate.id, version.id, to)
      notify(DONE_MESSAGE[to])
      onChanged()
    })

  const newVersion = () =>
    run(async () => {
      await estimatesService.createVersion(estimate.id)
      notify('Nouvelle version créée en brouillon.')
      onSelectVersion(undefined)
      onChanged()
    })

  const importFromMetre = () =>
    run(async () => {
      if (estimatesService.importMetre) {
        // Le serveur importe et valorise lui-même : on enregistre d'abord le brouillon pour qu'il parte de l'état affiché.
        if (dirty) await persist()
        const done = await estimatesService.importMetre(estimate.id, version.id)
        setDirty(false)
        setImportInfo({ sections: [], imported: done.imported, alreadyImported: done.alreadyImported, skipped: done.skipped })
        onChanged()
        return
      }
      const existing = new Set(allLines(draft).flatMap((l) => (l.metreLineId ? [l.metreLineId] : [])))
      const result = await loadMetreSections(estimate.projectId, existing)
      if (result.sections.length > 0) edit((v) => mergeSections(v, result.sections))
      setImportInfo(result)
    })

  async function switchVersion(id: string) {
    if (id === version.id) return
    if (editable && dirty) {
      try {
        await persist()
      } catch (e) {
        setError(e instanceof Error ? e.message : 'L’enregistrement a échoué.')
        return
      }
    }
    onSelectVersion(id)
  }

  const totals = versionTotals(draft)
  const problems = editable || version.status === 'en_validation' ? checkBeforeSubmit(draft) : []
  // Soumettre et suivre la réponse du client : modifier. Valider, émettre, renvoyer, annuler : valider.
  // Une seule version peut être acceptée par devis (le serveur le refuse aussi).
  const acceptedElsewhere = estimate.versions.find((v) => v.id !== version.id && v.status === 'accepte')
  const targets = TRANSITIONS[version.status].filter(
    (to) =>
      !(to === 'accepte' && acceptedElsewhere) &&
      can(to === 'en_validation' || to === 'accepte' || to === 'refuse' || to === 'expire' ? 'modifier' : 'valider', 'estimates'),
  )
  const lineColumns = (sectionId: string): Column<EstimateLine>[] => [
    {
      key: 'designation',
      header: 'Désignation',
      primary: true,
      cell: (l) => (
        <>
          {l.code && <span className="num mr-2 text-xs text-doux">{l.code}</span>}
          {l.designation}
          <span className="block text-xs font-normal text-doux">{COST_CATEGORY_LABEL[l.category]}</span>
          {l.flag && (
            <span className="mt-1 block">
              <Stamp tone="verif">À vérifier : {l.flag}</Stamp>
            </span>
          )}
        </>
      ),
    },
    { key: 'qty', header: 'Quantité', align: 'right', cell: (l) => <QtyCell value={l.quantity} unit={l.unit} /> },
    { key: 'pu', header: 'Prix unitaire', align: 'right', cell: (l) => <MoneyCell value={l.unitPrice} /> },
    { key: 'amount', header: 'Montant', align: 'right', cell: (l) => <MoneyCell value={lineAmount(l.quantity, l.unitPrice)} strong /> },
    ...(editable
      ? [
          {
            key: 'edit',
            header: 'Action',
            align: 'right' as const,
            cell: (l: EstimateLine) => (
              <Button variant="quiet" onClick={() => setLineModal({ sectionId, line: l })} aria-label={`Modifier ${l.designation}`}>
                <Pencil size={16} aria-hidden /> Modifier
              </Button>
            ),
          },
        ]
      : []),
  ]

  const versionColumns: Column<EstimateVersion>[] = [
    {
      key: 'v',
      header: 'Version',
      primary: true,
      cell: (v) => (
        <span className="flex flex-wrap items-center gap-2">
          Version {v.number}
          {v.id === version.id && <Stamp tone="actif">Affichée</Stamp>}
        </span>
      ),
    },
    { key: 'status', header: 'Statut', cell: (v) => <StatusStamp domain="devis" status={v.status} /> },
    { key: 'total', header: 'Total à payer', align: 'right', cell: (v) => <MoneyCell value={versionTotals(v).total} strong /> },
    { key: 'created', header: 'Créée le', cell: (v) => formatDate(v.createdAt) },
    { key: 'issued', header: 'Émise le', cell: (v) => (v.issuedAt ? formatDate(v.issuedAt) : <span className="text-doux">—</span>) },
  ]

  return (
    <>
      {error && <Alert tone="erreur">{error}</Alert>}
      {isPastValidity(version) && (
        <Alert>La date de validité est dépassée. Marquez le devis comme expiré ou créez une nouvelle version.</Alert>
      )}
      {acceptedElsewhere && (
        <Alert>
          La version {acceptedElsewhere.number} de ce devis est acceptée. Pour des travaux supplémentaires, créez un nouveau devis pour ce projet.
        </Alert>
      )}
      {!acceptedElsewhere && !isEditable(version.status) && (
        <Alert>
          Version figée : {version.status === 'en_validation' ? 'en cours de validation, renvoyez-la en brouillon pour la modifier.' : 'pour modifier ce devis, créez une nouvelle version.'}
        </Alert>
      )}
      {editable && problems.length > 0 && (
        <Alert>
          <span>
            À corriger avant soumission :
            <ul className="mt-1 list-disc pl-5 font-normal">
              {problems.slice(0, 5).map((p) => (
                <li key={p}>{p}</li>
              ))}
              {problems.length > 5 && <li>et {problems.length - 5} autre(s).</li>}
            </ul>
          </span>
        </Alert>
      )}
      {importInfo && (
        <Alert>
          <span>
            {importInfo.imported} {importInfo.imported > 1 ? 'lignes importées' : 'ligne importée'}
            {importInfo.alreadyImported > 0 && `, ${importInfo.alreadyImported} déjà présente(s)`}
            {importInfo.skipped.length > 0 && `, ${importInfo.skipped.length} ignorée(s) :`}
            {importInfo.skipped.length > 0 && (
              <ul className="mt-1 list-disc pl-5 font-normal">
                {importInfo.skipped.map((s) => (
                  <li key={s.label + s.reason}>
                    {s.label} : {s.reason}
                  </li>
                ))}
              </ul>
            )}
          </span>
        </Alert>
      )}

      <Panel cote className="mb-6 p-5">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="flex flex-wrap items-center gap-2">
            <StatusStamp domain="devis" status={version.status} />
            {estimate.isDemo && <Stamp>Démonstration</Stamp>}
            {dirty && <Stamp tone="verif">Modifications non enregistrées</Stamp>}
            {project && (
              <Link to={`/projets/${project.id}`} className="text-sm text-doux hover:text-encre hover:underline">
                {project.reference}, {project.name}
              </Link>
            )}
          </div>
          <div className="flex flex-wrap items-end gap-4">
            <div className="w-44">
              <Select
                label="Version"
                value={version.id}
                onValueChange={switchVersion}
                options={estimate.versions.map((v) => ({ value: v.id, label: `Version ${v.number}` }))}
              />
            </div>
            {estimate.versions.length > 1 && (
              <Button variant="quiet" onClick={() => setComparing(true)}>
                Comparer
              </Button>
            )}
            <CompareModal open={comparing} onOpenChange={setComparing} versions={estimate.versions} currentId={version.id} />
            <div className="text-right">
              <p className="text-xs text-doux">Total à payer</p>
              <p className="num text-xl font-semibold">
                <MoneyCell value={totals.total} strong />
              </p>
            </div>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap gap-2 border-t border-trait pt-4">
          {can('exporter', 'estimates') && (
            <Link to={`/devis/${estimate.id}/apercu?version=${version.id}`} className="btn-secondary">
              <FileText size={16} aria-hidden /> Aperçu PDF
            </Link>
          )}
          {version.status === 'accepte' && can('creer', 'invoices') && (
            <Link to={`/factures?devis=${estimate.id}`} className="btn-primary">
              <Receipt size={16} aria-hidden /> Facturer
            </Link>
          )}
          {editable && (
            <>
              <Button variant="secondary" loading={busy} disabled={!dirty} onClick={save}>
                <Save size={16} aria-hidden /> {dirty ? 'Enregistrer' : 'Enregistré'}
              </Button>
              <Button variant="secondary" loading={busy} onClick={importFromMetre}>
                <Download size={16} aria-hidden /> Importer depuis le métré
              </Button>
            </>
          )}
          {targets.map((to) => {
            const blocked = (to === 'en_validation' || to === 'envoye') && problems.length > 0
            return (
              <Button
                key={to}
                variant={to === 'annule' ? 'quiet' : to === 'envoye' || to === 'en_validation' ? 'primary' : 'secondary'}
                className={to === 'annule' ? 'text-brique' : undefined}
                loading={busy}
                disabled={blocked}
                onClick={() => (CONFIRM_TEXT[to] ? setPending(to) : changeStatus(to))}
              >
                {ACTION_LABEL[to]}
              </Button>
            )
          })}
          {canCreateVersion(estimate) && version.id === latestVersion(estimate).id && can('creer', 'estimates') && (
            <Button variant="secondary" loading={busy} onClick={newVersion}>
              <Plus size={16} aria-hidden /> Nouvelle version
            </Button>
          )}
        </div>
      </Panel>

      <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
        <div className="space-y-6">
          {draft.sections.length === 0 ? (
            <Panel className="p-6">
              <p className="text-sm text-doux">
                Ce devis ne contient aucun lot.
                {editable ? ' Ajoutez un lot, ou importez les lignes du métré.' : ''}
              </p>
            </Panel>
          ) : (
            draft.sections.map((section) => (
              <Panel as="section" key={section.id}>
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-trait px-4 py-3">
                  <div>
                    <h2 className="text-xl">{section.name}</h2>
                    <p className="text-sm text-doux">
                      Total du lot : <MoneyCell value={sectionTotal(section)} strong />
                    </p>
                  </div>
                  {editable && (
                    <div className="flex flex-wrap gap-1">
                      <Button variant="secondary" onClick={() => setLineModal({ sectionId: section.id })}>
                        <Plus size={16} aria-hidden /> Ajouter une ligne
                      </Button>
                      <Button variant="quiet" onClick={() => setSectionModal({ section })}>
                        Renommer
                      </Button>
                      <Button variant="quiet" className="text-brique" onClick={() => setSectionToDelete(section)}>
                        Supprimer
                      </Button>
                    </div>
                  )}
                </div>
                <DataTable
                  caption={`Lignes du lot ${section.name}`}
                  rows={section.lines}
                  columns={lineColumns(section.id)}
                  getRowKey={(l) => l.id}
                  empty="Aucune ligne dans ce lot."
                />
              </Panel>
            ))
          )}

          {editable && (
            <Button variant="secondary" onClick={() => setSectionModal({})}>
              <Plus size={16} aria-hidden /> Ajouter un lot
            </Button>
          )}

          <Panel as="section">
            <h2 className="p-5 pb-3 text-xl">Versions</h2>
            <DataTable caption="Versions du devis" rows={estimate.versions} columns={versionColumns} getRowKey={(v) => v.id} />
          </Panel>
        </div>

        <EstimateSummary draft={draft} totals={totals} editable={editable} onChange={(patch) => edit((v) => ({ ...v, ...patch }))} />
      </div>

      <LineModal
        open={lineModal !== null}
        onOpenChange={(o) => !o && setLineModal(null)}
        line={lineModal?.line}
        rates={rates.data ?? []}
        onSubmit={(line) => lineModal && edit((v) => upsertLine(v, lineModal.sectionId, line))}
        onRequestDelete={(l) => {
          setLineModal(null)
          setLineToDelete(l)
        }}
      />

      <SectionModal
        open={sectionModal !== null}
        onOpenChange={(o) => !o && setSectionModal(null)}
        section={sectionModal?.section}
        onSubmit={(name) => {
          const target = sectionModal?.section
          edit((v) => (target ? renameSection(v, target.id, name) : addSection(v, name)))
        }}
      />

      <Modal
        open={lineToDelete !== null}
        onOpenChange={(o) => !o && setLineToDelete(null)}
        title="Supprimer cette ligne ?"
        description={lineToDelete ? `« ${lineToDelete.designation} » sera retirée du devis. Pensez à enregistrer ensuite.` : undefined}
        footer={
          <>
            <Button variant="quiet" onClick={() => setLineToDelete(null)}>
              Annuler
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                if (lineToDelete) edit((v) => removeLine(v, lineToDelete.id))
                setLineToDelete(null)
              }}
            >
              Supprimer
            </Button>
          </>
        }
      />

      <Modal
        open={sectionToDelete !== null}
        onOpenChange={(o) => !o && setSectionToDelete(null)}
        title="Supprimer ce lot ?"
        description={sectionToDelete ? `« ${sectionToDelete.name} » et ses ${sectionToDelete.lines.length} ligne(s) seront retirés du devis.` : undefined}
        footer={
          <>
            <Button variant="quiet" onClick={() => setSectionToDelete(null)}>
              Annuler
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                if (sectionToDelete) edit((v) => removeSection(v, sectionToDelete.id))
                setSectionToDelete(null)
              }}
            >
              Supprimer
            </Button>
          </>
        }
      />

      <Modal
        open={pending !== null}
        onOpenChange={(o) => !o && setPending(null)}
        title={pending ? `${ACTION_LABEL[pending]} ?` : ''}
        description={pending ? CONFIRM_TEXT[pending] : undefined}
        footer={
          <>
            <Button variant="quiet" onClick={() => setPending(null)}>
              Annuler
            </Button>
            <Button variant={pending === 'annule' ? 'danger' : 'primary'} loading={busy} onClick={() => pending && changeStatus(pending)}>
              Confirmer
            </Button>
          </>
        }
      />
    </>
  )
}