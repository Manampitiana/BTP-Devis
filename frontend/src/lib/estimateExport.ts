/** Contenu de l'export Excel d'un devis (cahier des charges, 8.3). Les montants sont ceux du document PDF. */
import { COST_CATEGORY_LABEL } from '../features/estimates/schema'
import type { Client } from '../types/client'
import type { Estimate, EstimateLine, EstimateVersion } from '../types/estimate'
import type { Organization } from '../types/organization'
import type { Project } from '../types/project'
import { amountInWords } from './amountInWords'
import { formatDate } from './dates'
import { allLines, sectionTotal, versionTotals } from './estimates'
import { lineAmount, type CostCategory } from './money'
import { getStatus } from './status'
import { UNITS } from './units'
import type { Cell, Sheet } from './xlsx'

interface Args {
  estimate: Estimate
  version: EstimateVersion
  organization: Organization
  project?: Project | null
  client?: Client | null
}

const LINE_HEADER = ['Lot', 'Code', 'Désignation', 'Catégorie', 'Unité', 'Quantité', 'Prix unitaire (Ar)', 'Montant (Ar)']
const LINE_WIDTHS = [24, 10, 48, 16, 9, 12, 18, 18]

export function estimateSheets({ estimate, version, organization, project, client }: Args): Sheet[] {
  const totals = versionTotals(version)
  const { overheadPct, discountPct, taxPct } = version.params
  const pct = (n: number) => `${String(n).replace('.', ',')} %`

  const row = (lot: string, l: EstimateLine): Cell[] => [
    lot,
    l.code,
    l.designation,
    COST_CATEGORY_LABEL[l.category],
    UNITS[l.unit].symbol,
    l.quantity,
    l.unitPrice,
    lineAmount(l.quantity, l.unitPrice),
  ]

  /** Une feuille limitée à certaines catégories, avec son total. */
  const byCategory = (name: string, categories: CostCategory[]): Sheet => {
    const rows = version.sections.flatMap((s) => s.lines.filter((l) => categories.includes(l.category)).map((l) => row(s.name, l)))
    const total = categories.reduce((n, c) => n + totals.byCategory[c], 0)
    return {
      name,
      widths: LINE_WIDTHS,
      rows: [LINE_HEADER, ...rows, ['Total', null, null, null, null, null, null, total]],
      bold: [0, rows.length + 1],
    }
  }

  const summary: Cell[][] = [
    ['Devis', estimate.number],
    ['Version', version.number],
    ['Statut', getStatus('devis', version.status).label],
    ['Objet', estimate.title],
    ['Entreprise', organization.name],
    ['Client', client?.name],
    ['Projet', project ? `${project.reference}, ${project.name}` : undefined],
    ['Adresse du chantier', project?.siteAddress],
    [],
    ['Matériaux', totals.byCategory.materiaux],
    ['Main-d’œuvre', totals.byCategory.main_oeuvre],
    ['Transport', totals.byCategory.transport],
    ['Matériel', totals.byCategory.materiel],
    ['Sous-traitance', totals.byCategory.sous_traitance],
    ['Total des lots', totals.directCost],
    [`Frais généraux (${pct(overheadPct)})`, totals.overhead],
    [`Remise (${pct(discountPct)})`, -totals.discount],
    ['Sous-total', totals.subtotalAfterDiscount],
    [`Taxe (${pct(taxPct)})`, totals.tax],
    ['Total à payer (Ar)', totals.total],
    ['En lettres', amountInWords(totals.total)],
  ]

  const lots: Cell[][] = [['Lot', 'Nombre de lignes', 'Montant (Ar)'], ...version.sections.map((s) => [s.name, s.lines.length, sectionTotal(s)])]
  lots.push(['Total', allLines(version).length, totals.directCost])

  const details = version.sections.flatMap((s) => s.lines.map((l) => row(s.name, l)))

  return [
    { name: 'Résumé', widths: [30, 60], rows: summary, bold: [0, 19] },
    { name: 'Lots', widths: [36, 18, 18], rows: lots, bold: [0, lots.length - 1] },
    { name: 'Détail des lignes', widths: LINE_WIDTHS, rows: [LINE_HEADER, ...details], bold: [0] },
    byCategory('Matériaux', ['materiaux']),
    byCategory('Main-d’œuvre', ['main_oeuvre']),
    byCategory('Frais', ['transport', 'materiel', 'sous_traitance']),
    {
      name: 'Hypothèses',
      widths: [28, 80],
      rows: [
        ['Valable jusqu’au', version.validUntil ? formatDate(version.validUntil) : 'Non renseigné'],
        ['Modalités de paiement', version.paymentTerms || 'Non renseignées'],
        ['Exclusions et réserves', version.exclusions || 'Aucune exclusion mentionnée.'],
        ['Quantités', 'Les quantités de métré sont des estimations.'],
        ['Devise', 'Ariary (Ar)'],
      ],
    },
  ]
}