import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { Ban, CircleCheck, Copy, Pencil } from 'lucide-react'
import { DataTable, MoneyCell, QtyCell, type Column } from '../components/data'
import { PageHeader } from '../components/layout'
import { Alert, Button, DetailRow as Row, Modal, Notice, Panel, Stamp, StatusStamp } from '../components/ui'
import { PriceStateStamp } from '../features/materials/PriceStateStamp'
import { CatalogTabs } from '../features/works/CatalogTabs'
import { RecipeFormModal } from '../features/works/RecipeFormModal'
import { PHASE_LABEL } from '../features/works/schema'
import { WorkItemFormModal } from '../features/works/WorkItemFormModal'
import { useAsyncData } from '../hooks/useAsyncData'
import { useNotice } from '../hooks/useNotice'
import { formatDate } from '../lib/dates'
import { formatAr } from '../lib/money'
import { computeRecipeCost, type RecipeLine } from '../lib/recipes'
import { formatParam } from '../lib/rooms'
import { UNITS } from '../lib/units'
import { materialsService } from '../services/catalog'
import { worksService } from '../services/works'
import type { RecipeStatus } from '../types/works'

export default function WorkDetailPage() {
  const { workId = '' } = useParams()
  const navigate = useNavigate()
  const item = useAsyncData(() => worksService.getItem(workId), [workId])
  const cats = useAsyncData(() => worksService.listCategories(), [])
  const mats = useAsyncData(() => materialsService.list({ includeInactive: true }), [])

  const [editOpen, setEditOpen] = useState(false)
  const [recipeOpen, setRecipeOpen] = useState(false)
  const [validateOpen, setValidateOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState<string>()
  const { message, show } = useNotice()

  if (item.error) {
    return (
      <Panel className="p-6">
        <p className="text-sm font-medium text-brique">La fiche n’a pas pu être chargée : {item.error}</p>
        <Button variant="secondary" className="mt-3" onClick={item.reload}>
          Réessayer
        </Button>
      </Panel>
    )
  }
  if (item.data === undefined && item.loading) return <p className="text-sm text-doux">Chargement de la fiche…</p>

  const work = item.data
  if (!work) {
    return (
      <Panel className="p-6">
        <h1 className="text-xl md:text-3xl">Ouvrage introuvable</h1>
        <p className="mt-2 text-sm text-doux">Cette fiche n’existe pas ou a été retirée.</p>
        <Link to="/catalogue/ouvrages" className="btn-primary mt-4">
          Retour aux ouvrages
        </Link>
      </Panel>
    )
  }

  const categories = cats.data ?? []
  const category = categories.find((c) => c.id === work.categoryId)
  const materialMap = new Map((mats.data ?? []).map((r) => [r.material.id, r]))
  const activeMaterials = (mats.data ?? []).filter((r) => r.material.status === 'actif').map((r) => r.material)
  const cost = computeRecipeCost(work.components, materialMap)
  const unit = UNITS[work.unit].symbol

  async function run(action: () => Promise<unknown>, success: string) {
    setBusy(true)
    setActionError(undefined)
    try {
      await action()
      show(success)
      item.reload()
    } catch (e) {
      setActionError(e instanceof Error ? e.message : 'L’action a échoué.')
    } finally {
      setBusy(false)
    }
  }

  const changeStatus = (s: RecipeStatus, success: string) => run(() => worksService.setRecipeStatus(work.id, s), success)

  async function duplicate() {
    setBusy(true)
    try {
      const copy = await worksService.duplicateItem(work!.id)
      navigate(`/catalogue/ouvrages/${copy.id}`)
    } finally {
      setBusy(false)
    }
  }

  const columns: Column<RecipeLine>[] = [
    {
      key: 'material',
      header: 'Matériau',
      primary: true,
      cell: (l) =>
        l.material ? (
          <>
            <Link to={`/catalogue/${l.material.id}`} className="font-semibold hover:underline">
              {l.material.name}
            </Link>
            {l.component.technicalRef && <span className="block text-xs font-normal text-doux">Réf. {l.component.technicalRef}</span>}
          </>
        ) : (
          <span className="text-brique">Matériau introuvable</span>
        ),
    },
    {
      key: 'qty',
      header: `Par ${unit}`,
      align: 'right',
      cell: (l) => (l.material ? <QtyCell value={l.component.quantityPerUnit} unit={l.material.useUnit} /> : '—'),
    },
    { key: 'loss', header: 'Perte', align: 'right', cell: (l) => <span className="num">{formatParam(l.component.lossPct)} %</span> },
    {
      key: 'withLoss',
      header: 'Avec perte',
      align: 'right',
      cell: (l) => (l.material && l.quantityWithLoss !== undefined ? <QtyCell value={l.quantityWithLoss} unit={l.material.useUnit} /> : '—'),
    },
    {
      key: 'price',
      header: 'Prix unitaire',
      align: 'right',
      cell: (l) =>
        l.material && l.unitPrice !== undefined ? (
          <span className="flex flex-wrap items-center justify-end gap-2">
            {l.priceState === 'ancien' && <PriceStateStamp state="ancien" ageDays={l.ageDays} />}
            <span className="num whitespace-nowrap">
              {formatAr(l.unitPrice)}
              <span className="text-doux"> / {UNITS[l.material.useUnit].symbol}</span>
            </span>
          </span>
        ) : (
          <span className="text-sm text-brique">{l.issue}</span>
        ),
    },
    { key: 'amount', header: 'Montant', align: 'right', cell: (l) => (l.amount !== undefined ? <MoneyCell value={l.amount} strong /> : '—') },
  ]

  return (
    <>
      <PageHeader
        title={work.name}
        actionsRequire={{ action: 'modifier', resource: 'catalog' }}
        description={`${work.code}, ${category ? category.name.toLowerCase() : 'lot inconnu'}`}
        actions={
          <>
            <Button variant="secondary" onClick={() => setEditOpen(true)}>
              <Pencil size={16} aria-hidden /> Modifier
            </Button>
            <Button variant="quiet" loading={busy} onClick={duplicate}>
              <Copy size={16} aria-hidden /> Dupliquer
            </Button>
            <Button
              variant="quiet"
              loading={busy}
              onClick={() => run(() => worksService.setItemActive(work.id, !work.active), work.active ? 'Ouvrage désactivé.' : 'Ouvrage réactivé.')}
            >
              {work.active ? <Ban size={16} aria-hidden /> : <CircleCheck size={16} aria-hidden />}
              {work.active ? 'Désactiver' : 'Réactiver'}
            </Button>
          </>
        }
      />
      <CatalogTabs />

      {message && <Notice>{message}</Notice>}
      {actionError && <Alert tone="erreur">{actionError}</Alert>}

      <div className="mb-4 flex flex-wrap gap-2">
        {!work.active && <Stamp>Inactif</Stamp>}
        {work.isDemo && <Stamp>Démonstration</Stamp>}
      </div>

      <div className="grid gap-6">
        <Panel cote className="p-5">
          <h2 className="mb-2 text-xl">Fiche</h2>
          <dl className="divide-y divide-trait">
            <Row label="Lot">{category && `${category.code}, ${category.name} (${PHASE_LABEL[category.phase]})`}</Row>
            <Row label="Unité">{`${UNITS[work.unit].label} (${unit})`}</Row>
            <Row label="Méthode de métré">{work.measureMethod}</Row>
            <Row label="Description">{work.description}</Row>
            <Row label="Validation du métré">
              {work.structural ? <Stamp tone="verif">Structurel : validation humaine obligatoire</Stamp> : <span className="text-doux">Standard</span>}
            </Row>
          </dl>
        </Panel>

        <Panel as="section" cote>
          <div className="flex flex-wrap items-start justify-between gap-3 p-5 pb-3">
            <div>
              <h2 className="text-xl">Recette</h2>
              <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-doux">
                {work.components.length > 0 ? <StatusStamp domain="mesure" status={work.recipeStatus} /> : <Stamp>Aucune recette</Stamp>}
                {work.validatedAt && (
                  <span>
                    Validée par {work.validatedBy}, le {formatDate(work.validatedAt)}
                  </span>
                )}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" onClick={() => setRecipeOpen(true)}>
                <Pencil size={16} aria-hidden /> {work.components.length ? 'Modifier la recette' : 'Créer la recette'}
              </Button>
              {work.components.length > 0 && work.recipeStatus === 'brouillon' && (
                <Button variant="quiet" loading={busy} onClick={() => changeStatus('a_verifier', 'Recette marquée à vérifier.')}>
                  Marquer à vérifier
                </Button>
              )}
              {work.components.length > 0 && work.recipeStatus === 'a_verifier' && (
                <Button loading={busy} onClick={() => setValidateOpen(true)}>
                  Valider la recette
                </Button>
              )}
              {work.recipeStatus !== 'brouillon' && (
                <Button variant="quiet" loading={busy} onClick={() => changeStatus('brouillon', 'Recette remise en brouillon.')}>
                  Remettre en brouillon
                </Button>
              )}
            </div>
          </div>

          <div className="px-5">
            {work.components.length > 0 && work.recipeStatus !== 'validee' && (
              <Alert>
                Recette non validée. Ne l’utilisez pas dans un devis avant validation par une personne qualifiée : l’application ne fournit aucun dosage de référence.
              </Alert>
            )}
            {work.components.length > 0 && !cost.complete && (
              <Alert tone="erreur">Un matériau n’a pas de prix en vigueur : le coût est incomplet.</Alert>
            )}
          </div>

          {work.components.length === 0 ? (
            <p className="p-5 pt-0 text-sm text-doux">Aucun matériau associé. Créez la recette pour obtenir le coût des matériaux par {unit}.</p>
          ) : (
            <>
              <DataTable caption={`Recette de ${work.name}`} rows={cost.lines} columns={columns} getRowKey={(l) => l.component.id} />
              <div className="flex flex-wrap items-baseline justify-between gap-2 border-t border-encre px-5 py-4">
                <span className="font-semibold">Coût des matériaux par {unit}</span>
                <span className="text-right">
                  <MoneyCell value={cost.total} strong />
                  {!cost.complete && <span className="block text-xs text-brique">Incomplet</span>}
                </span>
              </div>
              <p className="px-5 pb-4 text-xs text-doux">Matériaux seulement : la main-d’œuvre, le transport et les frais s’ajoutent dans le devis.</p>
            </>
          )}
        </Panel>
      </div>

      <WorkItemFormModal
        open={editOpen}
        onOpenChange={setEditOpen}
        categories={categories}
        item={work}
        onSaved={() => {
          show('Modifications enregistrées.')
          item.reload()
        }}
      />

      <RecipeFormModal
        open={recipeOpen}
        onOpenChange={setRecipeOpen}
        item={work}
        materials={activeMaterials}
        onSaved={() => {
          show('Recette enregistrée, elle repasse en brouillon.')
          item.reload()
        }}
      />

      <Modal
        open={validateOpen}
        onOpenChange={setValidateOpen}
        title="Valider cette recette ?"
        description="Confirmez que les dosages et les pertes ont été vérifiés par une personne qualifiée. L’application ne les valide pas à votre place."
        footer={
          <>
            <Button variant="quiet" onClick={() => setValidateOpen(false)}>
              Annuler
            </Button>
            <Button
              loading={busy}
              onClick={async () => {
                await changeStatus('validee', 'Recette validée.')
                setValidateOpen(false)
              }}
            >
              Valider la recette
            </Button>
          </>
        }
      />
    </>
  )
}