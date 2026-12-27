/**
 * Règles métier du devis : statuts, contrôles avant envoi, totaux, import depuis le métré.
 * Logique pure. Le serveur Laravel restera l'autorité pour les calculs et les transitions.
 */
import type { MaterialRow } from '../types/catalog'
import type { Estimate, EstimateLine, EstimateSection, EstimateStatus, EstimateVersion } from '../types/estimate'
import type { MetreLine } from '../types/metre'
import type { WorkCategory, WorkItem } from '../types/works'
import { computeTotals, lineAmount, sum, validateTotalsParams, type Totals } from './money'
import { todayIso } from './pricing'
import { computeRecipeCost } from './recipes'

const uid = () => crypto.randomUUID()

// ---------------------------------------------------------------------------
// Statuts
// ---------------------------------------------------------------------------

/** Transitions autorisées. Un statut final n'a pas de sortie : on crée une nouvelle version. */
export const TRANSITIONS: Record<EstimateStatus, readonly EstimateStatus[]> = {
  brouillon: ['en_validation', 'annule'],
  en_validation: ['brouillon', 'envoye', 'annule'],
  envoye: ['accepte', 'refuse', 'expire', 'annule'],
  accepte: [],
  refuse: [],
  expire: [],
  annule: [],
}

/** Seul un brouillon est modifiable. Dès la validation, les données sont figées. */
export const isEditable = (s: EstimateStatus): boolean => s === 'brouillon'

export const latestVersion = (e: Estimate): EstimateVersion => e.versions[e.versions.length - 1]

/** Une nouvelle version se crée à partir d'une version figée, pas pendant une validation. */
export const canCreateVersion = (e: Estimate): boolean => {
  const s = latestVersion(e).status
  return s !== 'brouillon' && s !== 'en_validation'
}

/** Devis envoyé dont la date de validité est passée : à marquer « expiré » par un humain. */
export const isPastValidity = (v: EstimateVersion, today: string = todayIso()): boolean =>
  v.status === 'envoye' && Boolean(v.validUntil) && (v.validUntil as string) < today

// ---------------------------------------------------------------------------
// Totaux
// ---------------------------------------------------------------------------

export const allLines = (v: EstimateVersion): EstimateLine[] => v.sections.flatMap((s) => s.lines)

export const versionTotals = (v: EstimateVersion): Totals => computeTotals(allLines(v), v.params)

export const sectionTotal = (s: EstimateSection) => sum(s.lines.map((l) => lineAmount(l.quantity, l.unitPrice)))

// ---------------------------------------------------------------------------
// Contrôles avant soumission ou émission
// ---------------------------------------------------------------------------

export function checkBeforeSubmit(v: EstimateVersion, today: string = todayIso()): string[] {
  const problems: string[] = []
  const lines = allLines(v)
  if (lines.length === 0) problems.push('Le devis ne contient aucune ligne.')

  for (const l of lines) {
    const name = l.designation.trim() ? `« ${l.designation.trim()} »` : 'Une ligne sans désignation'
    if (!l.designation.trim()) problems.push('Une ligne n’a pas de désignation.')
    if (!(l.quantity > 0)) problems.push(`${name} : quantité à renseigner.`)
    if (!(l.unitPrice > 0)) problems.push(`${name} : prix à renseigner.`)
  }

  const flagged = lines.filter((l) => l.flag).length
  if (flagged > 0) problems.push(`${flagged} ${flagged > 1 ? 'lignes sont à vérifier' : 'ligne est à vérifier'}.`)

  const params = validateTotalsParams(v.params)
  if (!params.ok) problems.push(params.error)

  if (!v.validUntil) problems.push('Indiquez la date de validité du devis.')
  else if (v.validUntil < today) problems.push('La date de validité est dépassée.')

  return problems
}

// ---------------------------------------------------------------------------
// Modification d'une version (fonctions pures, retournent une nouvelle version)
// ---------------------------------------------------------------------------

export const addSection = (v: EstimateVersion, name: string): EstimateVersion => ({
  ...v,
  sections: [...v.sections, { id: uid(), name: name.trim(), lines: [] }],
})

export const renameSection = (v: EstimateVersion, id: string, name: string): EstimateVersion => ({
  ...v,
  sections: v.sections.map((s) => (s.id === id ? { ...s, name: name.trim() } : s)),
})

export const removeSection = (v: EstimateVersion, id: string): EstimateVersion => ({
  ...v,
  sections: v.sections.filter((s) => s.id !== id),
})

/** Remplace la ligne si elle existe déjà, sinon l'ajoute à la section indiquée. */
export function upsertLine(v: EstimateVersion, sectionId: string, line: EstimateLine): EstimateVersion {
  const exists = v.sections.some((s) => s.lines.some((l) => l.id === line.id))
  return {
    ...v,
    sections: v.sections.map((s) =>
      exists
        ? { ...s, lines: s.lines.map((l) => (l.id === line.id ? line : l)) }
        : s.id === sectionId
          ? { ...s, lines: [...s.lines, line] }
          : s,
    ),
  }
}

export const removeLine = (v: EstimateVersion, lineId: string): EstimateVersion => ({
  ...v,
  sections: v.sections.map((s) => ({ ...s, lines: s.lines.filter((l) => l.id !== lineId) })),
})

/** Ajoute des sections importées : fusionne par nom de lot, sinon crée la section. */
export function mergeSections(v: EstimateVersion, incoming: readonly EstimateSection[]): EstimateVersion {
  let sections = [...v.sections]
  for (const inc of incoming) {
    const i = sections.findIndex((s) => s.name === inc.name)
    if (i >= 0) sections[i] = { ...sections[i], lines: [...sections[i].lines, ...inc.lines] }
    else sections = [...sections, inc]
  }
  return { ...v, sections }
}

/** Copie d'une version en brouillon, avec de nouveaux identifiants. Les drapeaux « à vérifier » sont conservés. */
export function copyAsNewVersion(v: EstimateVersion, number: number, createdBy: string, createdAt: string): EstimateVersion {
  return {
    id: uid(),
    number,
    status: 'brouillon',
    params: { ...v.params },
    validUntil: v.validUntil,
    paymentTerms: v.paymentTerms,
    exclusions: v.exclusions,
    createdAt,
    createdBy,
    sections: v.sections.map((s) => ({ ...s, id: uid(), lines: s.lines.map((l) => ({ ...l, id: uid() })) })),
  }
}

// ---------------------------------------------------------------------------
// Import depuis le métré
// ---------------------------------------------------------------------------

export interface MetreImport {
  sections: EstimateSection[]
  imported: number
  alreadyImported: number
  skipped: Array<{ label: string; reason: string }>
}

interface MetreImportArgs {
  metreLines: readonly MetreLine[]
  items: ReadonlyMap<string, WorkItem>
  categories: readonly WorkCategory[]
  materials: ReadonlyMap<string, MaterialRow>
  /** Libellé « Niveau, Pièce » par identifiant de pièce. */
  locations: ReadonlyMap<string, string>
  /** Lignes de métré déjà présentes dans le devis. */
  existing: ReadonlySet<string>
}

/**
 * Transforme les lignes de métré utilisables en lignes de devis, regroupées par lot.
 * Utilisables : mesure validée, ou calculée sur un ouvrage non structurel.
 * Le prix unitaire importé ne couvre QUE les matériaux de la recette : main-d'œuvre,
 * transport et frais s'ajoutent à part. Une recette incomplète ou non validée lève un drapeau.
 */
export function sectionsFromMetre(args: MetreImportArgs): MetreImport {
  const { metreLines, items, categories, materials, locations, existing } = args
  const byCategory = new Map<string, EstimateSection>()
  const skipped: MetreImport['skipped'] = []
  let imported = 0
  let alreadyImported = 0

  for (const m of metreLines) {
    if (m.status === 'rejetee') continue
    const item = items.get(m.workItemId)
    if (!item) continue
    const place = m.roomId ? locations.get(m.roomId) : undefined
    const label = place ? `${item.name} (${place})` : item.name

    if (existing.has(m.id)) {
      alreadyImported++
      continue
    }
    if (m.status === 'brouillon') {
      skipped.push({ label, reason: 'Mesure en brouillon' })
      continue
    }
    if (m.status === 'a_verifier') {
      skipped.push({ label, reason: 'Mesure à vérifier' })
      continue
    }
    if (m.status === 'calculee' && item.structural) {
      skipped.push({ label, reason: 'Ouvrage structurel : mesure à valider' })
      continue
    }

    const reasons: string[] = []
    const cost = computeRecipeCost(item.components, materials)
    if (item.components.length === 0) reasons.push('Aucune recette : prix à saisir')
    else {
      if (item.recipeStatus !== 'validee') reasons.push('Recette non validée')
      if (!cost.complete) reasons.push('Prix de matériau manquant')
    }

    const line: EstimateLine = {
      id: uid(),
      code: item.code,
      designation: label,
      unit: item.unit,
      quantity: m.result.value,
      unitPrice: item.components.length ? cost.total : 0,
      category: 'materiaux',
      source: 'metre',
      metreLineId: m.id,
      workItemId: item.id,
      flag: reasons.length ? reasons.join(' ; ') : undefined,
    }

    const lot = categories.find((c) => c.id === item.categoryId)
    const key = lot?.id ?? 'autres'
    const section = byCategory.get(key) ?? { id: uid(), name: lot ? `${lot.code}, ${lot.name}` : 'Autres', lines: [] }
    section.lines.push(line)
    byCategory.set(key, section)
    imported++
  }

  const order = (key: string) => categories.find((c) => c.id === key)?.order ?? 999
  const sections = [...byCategory.entries()].sort((a, b) => order(a[0]) - order(b[0])).map(([, s]) => s)
  return { sections, imported, alreadyImported, skipped }
}