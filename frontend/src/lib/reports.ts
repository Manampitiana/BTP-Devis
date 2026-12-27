/**
 * Agrégations des rapports et du tableau de bord. Logique pure : elle ne lit rien,
 * elle reçoit les données déjà chargées. Aucun total n'est stocké, tout se recalcule.
 */
import type { Client } from '../types/client'
import type { Estimate, EstimateStatus } from '../types/estimate'
import type { Expense } from '../types/expense'
import type { InvoiceRow } from '../types/invoice'
import type { MaterialRow } from '../types/catalog'
import type { Project, ProjectStatus } from '../types/project'
import { isPastValidity, latestVersion, versionTotals } from './estimates'
import { accountSummary, confirmedPaid, invoiceStatus } from './invoices'
import { sum, type Ariary } from './money'
import { currentPrice, priceState, todayIso } from './pricing'
import { budgetSource, compareByCategory, projectVariance, type TrackingRow } from './tracking'

export interface ReportData {
  estimates: Estimate[]
  projects: Project[]
  clients: Client[]
  invoices: InvoiceRow[]
  materials: MaterialRow[]
  expenses: Expense[]
  /**
   * Ce que le profil a le droit de consulter. Un profil qui lit les rapports n'a pas forcément les factures ni les
   * dépenses (le commercial n'a pas les dépenses) : une section sans accès est masquée, jamais affichée à zéro.
   */
  access?: { invoices: boolean; expenses: boolean }
}

/** Filtres des rapports (cahier des charges, 5.14) : période, client, projet. */
export interface ReportFilters {
  /** AAAA-MM-JJ, inclus. */
  from?: string
  to?: string
  clientId?: string
  projectId?: string
}

export const ESTIMATE_STATUS_ORDER: readonly EstimateStatus[] = ['brouillon', 'en_validation', 'envoye', 'accepte', 'refuse', 'expire', 'annule']
export const PROJECT_STATUS_ORDER: readonly ProjectStatus[] = ['brouillon', 'etude', 'valide', 'en_cours', 'suspendu', 'termine', 'archive']

const inRange = (date: string, f: ReportFilters): boolean => (!f.from || date >= f.from) && (!f.to || date <= f.to)

/** Projets retenus par les filtres client et projet (la période s'applique ensuite à chaque type de donnée). */
function projectIds(data: ReportData, f: ReportFilters): Set<string> {
  return new Set(data.projects.filter((p) => (!f.clientId || p.clientId === f.clientId) && (!f.projectId || p.id === f.projectId)).map((p) => p.id))
}

// ---------------------------------------------------------------------------
// Devis et projets
// ---------------------------------------------------------------------------

export interface CountTotal<S extends string> {
  status: S
  count: number
  total: Ariary
}

/** Valeur des devis par statut, d'après la version courante de chaque devis. */
export function estimatesByStatus(data: ReportData, f: ReportFilters = {}): Array<CountTotal<EstimateStatus>> {
  const ids = projectIds(data, f)
  const list = data.estimates.filter((e) => ids.has(e.projectId) && inRange(e.createdAt, f))
  return ESTIMATE_STATUS_ORDER.map((status) => {
    const items = list.filter((e) => latestVersion(e).status === status)
    return { status, count: items.length, total: sum(items.map((e) => versionTotals(latestVersion(e)).total)) }
  })
}

export function projectsByStatus(data: ReportData, f: ReportFilters = {}): Array<{ status: ProjectStatus; count: number }> {
  const ids = projectIds(data, f)
  const list = data.projects.filter((p) => ids.has(p.id) && inRange(p.createdAt, f))
  return PROJECT_STATUS_ORDER.map((status) => ({ status, count: list.filter((p) => p.status === status).length }))
}

// ---------------------------------------------------------------------------
// Facturation
// ---------------------------------------------------------------------------

export interface ClientBilling {
  clientId: string
  name: string
  billed: Ariary
  collected: Ariary
  outstanding: Ariary
}

export interface InvoiceReport {
  billed: Ariary
  collected: Ariary
  outstanding: Ariary
  overdueCount: number
  overdueAmount: Ariary
  byClient: ClientBilling[]
}

export function invoiceReport(data: ReportData, f: ReportFilters = {}, today: string = todayIso()): InvoiceReport {
  const ids = projectIds(data, f)
  const rows = data.invoices.filter((r) => ids.has(r.invoice.projectId) && inRange(r.invoice.issueDate ?? r.invoice.createdAt, f))
  const summary = accountSummary(rows)
  const overdue = rows.filter((r) => invoiceStatus(r.invoice, r.payments, today) === 'echue')

  const clientOfProject = new Map(data.projects.map((p) => [p.id, p.clientId]))
  const names = new Map(data.clients.map((c) => [c.id, c.name]))
  const groups = new Map<string, InvoiceRow[]>()
  for (const r of rows) {
    const clientId = clientOfProject.get(r.invoice.projectId)
    if (!clientId) continue
    groups.set(clientId, [...(groups.get(clientId) ?? []), r])
  }
  const byClient = [...groups.entries()]
    .map(([clientId, list]) => {
      const s = accountSummary(list)
      return { clientId, name: names.get(clientId) ?? 'Client inconnu', billed: s.billed, collected: s.paid, outstanding: s.balance }
    })
    .filter((c) => c.billed > 0)
    .sort((a, b) => b.outstanding - a.outstanding)

  return {
    billed: summary.billed,
    collected: summary.paid,
    outstanding: summary.balance,
    overdueCount: overdue.length,
    overdueAmount: sum(overdue.map((r) => r.invoice.amount - confirmedPaid(r.payments))),
    byClient,
  }
}

// ---------------------------------------------------------------------------
// Prévisionnel contre réel
// ---------------------------------------------------------------------------

export interface VarianceRow {
  project: Project
  estimateNumber: string
  row: TrackingRow
}

/** Un projet par ligne, avec son budget (devis accepté), l'engagé et le dépensé. Les projets sans devis accepté n'ont pas de budget. */
export function varianceReport(data: ReportData, f: ReportFilters = {}): VarianceRow[] {
  const ids = projectIds(data, f)
  return data.projects
    .filter((p) => ids.has(p.id))
    .flatMap((project) => {
      const source = budgetSource(data.estimates, project.id)
      if (!source) return []
      const expenses = data.expenses.filter((e) => e.projectId === project.id && inRange(e.date, f))
      return [{ project, estimateNumber: source.estimate.number, row: projectVariance(source.version, expenses) }]
    })
}

// ---------------------------------------------------------------------------
// Prix des matériaux
// ---------------------------------------------------------------------------

export interface PricePointRow {
  date: string
  price: Ariary
  supplier?: string
}

/** Historique des prix d'un matériau, du plus ancien au plus récent. */
export function priceSeries(row: MaterialRow): PricePointRow[] {
  return [...row.prices]
    .sort((a, b) => a.effectiveDate.localeCompare(b.effectiveDate))
    .map((p) => ({ date: p.effectiveDate, price: p.price, supplier: p.supplier }))
}

// ---------------------------------------------------------------------------
// Tableau de bord
// ---------------------------------------------------------------------------

export interface DashboardKpis {
  openEstimates: { count: number; total: Ariary }
  acceptedEstimates: { count: number; total: Ariary }
  activeProjects: number
  collected: Ariary
  outstanding: Ariary
  overdueCount: number
  overdueAmount: Ariary
}

export function dashboardKpis(data: ReportData, today: string = todayIso()): DashboardKpis {
  const byStatus = estimatesByStatus(data)
  const pick = (...statuses: EstimateStatus[]) => {
    const rows = byStatus.filter((r) => statuses.includes(r.status))
    return { count: sum(rows.map((r) => r.count)), total: sum(rows.map((r) => r.total)) }
  }
  const billing = invoiceReport(data, {}, today)
  return {
    openEstimates: pick('brouillon', 'en_validation', 'envoye'),
    acceptedEstimates: pick('accepte'),
    activeProjects: data.projects.filter((p) => p.status === 'en_cours').length,
    collected: billing.collected,
    outstanding: billing.outstanding,
    overdueCount: billing.overdueCount,
    overdueAmount: billing.overdueAmount,
  }
}

export interface DashboardAlert {
  id: string
  tone: 'verif' | 'erreur'
  message: string
  to: string
}

const plural = (n: number, one: string, many: string) => (n > 1 ? many : one)

/** Ce qui demande une action : devis à valider, validité dépassée, factures échues, prix, budgets. */
export function dashboardAlerts(data: ReportData, today: string = todayIso()): DashboardAlert[] {
  const alerts: DashboardAlert[] = []

  const billing = invoiceReport(data, {}, today)
  if (billing.overdueCount > 0) {
    alerts.push({
      id: 'factures-echues',
      tone: 'erreur',
      message: `${billing.overdueCount} ${plural(billing.overdueCount, 'facture est échue', 'factures sont échues')} avec un reste à encaisser.`,
      to: '/factures',
    })
  }

  const overBudget = data.projects.filter((p) => {
    const source = budgetSource(data.estimates, p.id)
    if (!source) return false
    const expenses = data.expenses.filter((e) => e.projectId === p.id)
    return compareByCategory(source.version, expenses).some((r) => r.state === 'depasse' || r.state === 'hors_budget')
  })
  if (overBudget.length > 0) {
    alerts.push({
      id: 'budgets',
      tone: 'erreur',
      message: `${overBudget.length} ${plural(overBudget.length, 'projet a une catégorie', 'projets ont une catégorie')} hors budget ou en dépassement.`,
      to: overBudget.length === 1 ? `/projets/${overBudget[0].id}/suivi` : '/projets',
    })
  }

  const validating = data.estimates.filter((e) => latestVersion(e).status === 'en_validation').length
  if (validating > 0) {
    alerts.push({
      id: 'devis-validation',
      tone: 'verif',
      message: `${validating} ${plural(validating, 'devis est', 'devis sont')} en attente de validation.`,
      to: '/devis',
    })
  }

  const expired = data.estimates.filter((e) => isPastValidity(latestVersion(e), today)).length
  if (expired > 0) {
    alerts.push({
      id: 'devis-validite',
      tone: 'verif',
      message: `${expired} ${plural(expired, 'devis envoyé a dépassé', 'devis envoyés ont dépassé')} sa date de validité.`,
      to: '/devis',
    })
  }

  const stale = data.materials.filter((r) => r.material.status === 'actif' && priceState(currentPrice(r.prices, today), today).state !== 'ok').length
  if (stale > 0) {
    alerts.push({
      id: 'prix',
      tone: 'verif',
      message: `${stale} ${plural(stale, 'matériau a un prix ancien ou manquant', 'matériaux ont un prix ancien ou manquant')}.`,
      to: '/catalogue',
    })
  }

  return alerts
}

// ---------------------------------------------------------------------------
// Affichage
// ---------------------------------------------------------------------------

/** 9 823 000 → « 9,8 M », pour les axes des graphiques. */
export function formatCompactAr(n: number): string {
  if (Math.abs(n) >= 1_000_000) return `${(n / 1_000_000).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} M`
  if (Math.abs(n) >= 1_000) return `${Math.round(n / 1_000).toLocaleString('fr-FR')} k`
  return String(n)
}