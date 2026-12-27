/**
 * Service Lots, ouvrages et recettes : simulé en mémoire, ou branché sur l'API Laravel (/api/v1/work-categories,
 * /work-items) quand VITE_API_URL est renseignée. Même contrat dans les deux cas. Les recettes de démonstration
 * sont FICTIVES : ni dosage, ni rendement, ni taux de perte de référence. Les identifiants de démonstration
 * sont ceux du seeder Laravel (DemoWorksSeeder).
 */
import type { RecipeComponent, RecipeStatus, WorkCategory, WorkCategoryInput, WorkItem, WorkItemInput, WorkQuery, WorksService } from '../types/works'
import { apiWorksService } from './api/apiWorks'
import { isApiMode } from './api/httpClient'

const delay = (ms = 250) => new Promise<void>((resolve) => window.setTimeout(resolve, ms))
const normalize = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
const today = () => new Date().toISOString().slice(0, 10)
const CURRENT_USER = 'Utilisateur démo'

const cat = (n: number, code: string, name: string, phase: WorkCategory['phase']): WorkCategory => ({
  id: `d3a80000-0000-4000-8000-${String(n).padStart(12, '0')}`,
  code,
  name,
  phase,
  order: n,
  active: true,
})

let categories: WorkCategory[] = [
  cat(1, 'PR', 'Préparation', 'preparation'),
  cat(2, 'TE', 'Terrassement', 'terrassement'),
  cat(3, 'FO', 'Fondations', 'gros_oeuvre'),
  cat(4, 'GO', 'Gros œuvre', 'gros_oeuvre'),
  cat(5, 'CT', 'Charpente et toiture', 'gros_oeuvre'),
  cat(6, 'ME', 'Menuiserie', 'second_oeuvre'),
  cat(7, 'PL', 'Plomberie', 'second_oeuvre'),
  cat(8, 'EL', 'Électricité', 'second_oeuvre'),
  cat(9, 'RV', 'Revêtements', 'finition'),
  cat(10, 'PP', 'Plafonds et peinture', 'finition'),
  cat(11, 'EX', 'Extérieurs', 'exterieur'),
  cat(12, 'RE', 'Réception', 'finition'),
]

const comp = (id: string, materialId: string, quantityPerUnit: number, lossPct: number, technicalRef?: string): RecipeComponent => ({
  id,
  materialId,
  quantityPerUnit,
  lossPct,
  technicalRef,
})

let items: WorkItem[] = [
  {
    id: 'd3a90000-0000-4000-8000-000000000001',
    code: 'PR-01',
    name: 'Implantation et piquetage',
    categoryId: 'd3a80000-0000-4000-8000-000000000001',
    unit: 'forfait',
    structural: false,
    measureMethod: 'Forfait global pour l’emprise du bâtiment, selon le plan d’implantation.',
    components: [],
    recipeStatus: 'brouillon',
    active: true,
    isDemo: true,
  },
  {
    id: 'd3a90000-0000-4000-8000-000000000002',
    code: 'GO-01',
    name: 'Mortier',
    categoryId: 'd3a80000-0000-4000-8000-000000000004',
    unit: 'm3',
    structural: true,
    measureMethod: 'Volume mis en œuvre, calculé à partir des dimensions validées de l’ouvrage.',
    components: [
      comp('rc1', 'd3a60000-0000-4000-8000-000000000001', 250, 0, 'Dosage fictif de démonstration'),
      comp('rc2', 'd3a60000-0000-4000-8000-000000000002', 1, 0, 'Dosage fictif de démonstration'),
    ],
    recipeStatus: 'brouillon',
    active: true,
    isDemo: true,
  },
  {
    id: 'd3a90000-0000-4000-8000-000000000003',
    code: 'RV-01',
    name: 'Pose de carrelage 60 × 60',
    categoryId: 'd3a80000-0000-4000-8000-000000000009',
    unit: 'm2',
    structural: false,
    measureMethod: 'Surface nette à couvrir, ouvertures déduites (voir la formule du métré).',
    components: [
      comp('rc3', 'd3a60000-0000-4000-8000-000000000007', 1, 5, 'Taux de perte fictif'),
      comp('rc4', 'd3a60000-0000-4000-8000-000000000001', 4, 0, 'Quantité fictive'),
    ],
    recipeStatus: 'a_verifier',
    active: true,
    isDemo: true,
  },
  {
    id: 'd3a90000-0000-4000-8000-000000000004',
    code: 'PP-01',
    name: 'Peinture acrylique, 2 couches',
    categoryId: 'd3a80000-0000-4000-8000-000000000010',
    unit: 'm2',
    structural: false,
    measureMethod: 'Surface à peindre multipliée par le nombre de couches, selon le rendement du fabricant.',
    components: [comp('rc5', 'd3a60000-0000-4000-8000-000000000008', 0.25, 10, 'Rendement fictif')],
    recipeStatus: 'validee',
    validatedBy: 'Hery R. (démo)',
    validatedAt: '2026-10-01',
    active: true,
    isDemo: true,
  },
  {
    id: 'd3a90000-0000-4000-8000-000000000005',
    code: 'GO-10',
    name: 'Maçonnerie des murs extérieurs',
    categoryId: 'd3a80000-0000-4000-8000-000000000004',
    unit: 'm3',
    structural: true,
    measureMethod: 'Volume net : longueur d’axe × hauteur − ouvertures, multiplié par l’épaisseur de chaque mur (quantité issue du plan).',
    // Aucune recette ni prix : ce sont l'entreprise et ses fournisseurs qui les saisissent. Le devis signale « prix à saisir ».
    components: [],
    recipeStatus: 'brouillon',
    active: true,
    isDemo: true,
  },
  {
    id: 'd3a90000-0000-4000-8000-000000000006',
    code: 'GO-11',
    name: 'Maçonnerie des cloisons et murs intérieurs',
    categoryId: 'd3a80000-0000-4000-8000-000000000004',
    unit: 'm2',
    structural: false,
    measureMethod: 'Surface nette : longueur d’axe × hauteur − ouvertures (quantité issue du plan).',
    // Aucune recette ni prix : ce sont l'entreprise et ses fournisseurs qui les saisissent. Le devis signale « prix à saisir ».
    components: [],
    recipeStatus: 'brouillon',
    active: true,
    isDemo: true,
  },
  {
    id: 'd3a90000-0000-4000-8000-000000000007',
    code: 'GO-12',
    name: 'Linteaux',
    categoryId: 'd3a80000-0000-4000-8000-000000000004',
    unit: 'm',
    structural: true,
    measureMethod: 'Longueur : largeur de chaque ouverture plus les appuis de chaque côté (quantité issue du plan).',
    // Aucune recette ni prix : ce sont l'entreprise et ses fournisseurs qui les saisissent. Le devis signale « prix à saisir ».
    components: [],
    recipeStatus: 'brouillon',
    active: true,
    isDemo: true,
  },
  {
    id: 'd3a90000-0000-4000-8000-000000000008',
    code: 'CT-10',
    name: 'Toiture',
    categoryId: 'd3a80000-0000-4000-8000-000000000005',
    unit: 'm2',
    structural: true,
    measureMethod: 'Surface de couverture à partir de l’emprise du plan ; pente et débord à préciser.',
    // Aucune recette ni prix : ce sont l'entreprise et ses fournisseurs qui les saisissent. Le devis signale « prix à saisir ».
    components: [],
    recipeStatus: 'brouillon',
    active: true,
    isDemo: true,
  },
  {
    id: 'd3a90000-0000-4000-8000-000000000009',
    code: 'ME-10',
    name: 'Porte intérieure',
    categoryId: 'd3a80000-0000-4000-8000-000000000006',
    unit: 'u',
    structural: false,
    measureMethod: 'Nombre de portes posées sur le plan, par dimension.',
    // Aucune recette ni prix : ce sont l'entreprise et ses fournisseurs qui les saisissent. Le devis signale « prix à saisir ».
    components: [],
    recipeStatus: 'brouillon',
    active: true,
    isDemo: true,
  },
  {
    id: 'd3a90000-0000-4000-8000-000000000010',
    code: 'ME-11',
    name: 'Fenêtre',
    categoryId: 'd3a80000-0000-4000-8000-000000000006',
    unit: 'u',
    structural: false,
    measureMethod: 'Nombre de fenêtres posées sur le plan, par dimension.',
    // Aucune recette ni prix : ce sont l'entreprise et ses fournisseurs qui les saisissent. Le devis signale « prix à saisir ».
    components: [],
    recipeStatus: 'brouillon',
    active: true,
    isDemo: true,
  },
  {
    id: 'd3a90000-0000-4000-8000-000000000011',
    code: 'RV-10',
    name: 'Enduit des murs intérieurs',
    categoryId: 'd3a80000-0000-4000-8000-000000000009',
    unit: 'm2',
    structural: false,
    measureMethod: 'Surface nette des murs de chaque pièce, ouvertures déduites (voir le métré du plan).',
    // Aucune recette ni prix : ce sont l'entreprise et ses fournisseurs qui les saisissent. Le devis signale « prix à saisir ».
    components: [],
    recipeStatus: 'brouillon',
    active: true,
    isDemo: true,
  },
  {
    id: 'd3a90000-0000-4000-8000-000000000012',
    code: 'RV-11',
    name: 'Enduit des façades',
    categoryId: 'd3a80000-0000-4000-8000-000000000009',
    unit: 'm2',
    structural: false,
    measureMethod: 'Surface des murs extérieurs, ouvertures déduites (quantité issue du plan).',
    // Aucune recette ni prix : ce sont l'entreprise et ses fournisseurs qui les saisissent. Le devis signale « prix à saisir ».
    components: [],
    recipeStatus: 'brouillon',
    active: true,
    isDemo: true,
  },
  {
    id: 'd3a90000-0000-4000-8000-000000000013',
    code: 'RV-12',
    name: 'Plinthes',
    categoryId: 'd3a80000-0000-4000-8000-000000000009',
    unit: 'm',
    structural: false,
    measureMethod: 'Périmètre des pièces moins la largeur des portes (quantité issue du plan).',
    // Aucune recette ni prix : ce sont l'entreprise et ses fournisseurs qui les saisissent. Le devis signale « prix à saisir ».
    components: [],
    recipeStatus: 'brouillon',
    active: true,
    isDemo: true,
  },
]

function assertUniqueCode(code: string, exceptId?: string) {
  const clash = items.some((i) => i.id !== exceptId && i.code.toLowerCase() === code.trim().toLowerCase())
  if (clash) throw new Error('Ce code est déjà utilisé par un autre ouvrage.')
}

const mockWorksService: WorksService = {
  // ---- Lots -------------------------------------------------------------
  async listCategories(): Promise<WorkCategory[]> {
    await delay(150)
    return [...categories].sort((a, b) => a.order - b.order)
  },

  async createCategory(input: WorkCategoryInput): Promise<WorkCategory> {
    await delay()
    if (categories.some((c) => c.code.toLowerCase() === input.code.trim().toLowerCase())) {
      throw new Error('Ce code de lot existe déjà.')
    }
    const order = Math.max(0, ...categories.map((c) => c.order)) + 1
    const created: WorkCategory = { ...input, code: input.code.trim().toUpperCase(), id: crypto.randomUUID(), order, active: true }
    categories = [...categories, created]
    return created
  },

  async updateCategory(id: string, input: WorkCategoryInput): Promise<WorkCategory> {
    await delay()
    const current = categories.find((c) => c.id === id)
    if (!current) throw new Error('Lot introuvable')
    if (categories.some((c) => c.id !== id && c.code.toLowerCase() === input.code.trim().toLowerCase())) {
      throw new Error('Ce code de lot existe déjà.')
    }
    const updated = { ...current, ...input, code: input.code.trim().toUpperCase() }
    categories = categories.map((c) => (c.id === id ? updated : c))
    return updated
  },

  async setCategoryActive(id: string, active: boolean): Promise<void> {
    await delay()
    categories = categories.map((c) => (c.id === id ? { ...c, active } : c))
  },

  // ---- Ouvrages ---------------------------------------------------------
  async listItems(query: WorkQuery = {}): Promise<WorkItem[]> {
    await delay()
    const needle = query.search ? normalize(query.search.trim()) : ''
    return items
      .filter((i) => query.includeInactive || i.active)
      .filter((i) => !query.categoryId || i.categoryId === query.categoryId)
      .filter((i) => !needle || [i.name, i.code].some((v) => normalize(v).includes(needle)))
      .sort((a, b) => a.code.localeCompare(b.code, 'fr'))
  },

  async getItem(id: string): Promise<WorkItem | null> {
    await delay(150)
    return items.find((i) => i.id === id) ?? null
  },

  async createItem(input: WorkItemInput): Promise<WorkItem> {
    await delay()
    assertUniqueCode(input.code)
    const item: WorkItem = {
      ...input,
      code: input.code.trim().toUpperCase(),
      id: crypto.randomUUID(),
      components: [],
      recipeStatus: 'brouillon',
      active: true,
      isDemo: false,
    }
    items = [...items, item]
    return item
  },

  async updateItem(id: string, input: WorkItemInput): Promise<WorkItem> {
    await delay()
    const current = items.find((i) => i.id === id)
    if (!current) throw new Error('Ouvrage introuvable')
    assertUniqueCode(input.code, id)
    const updated = { ...current, ...input, code: input.code.trim().toUpperCase() }
    items = items.map((i) => (i.id === id ? updated : i))
    return updated
  },

  /** Copie l'ouvrage et sa recette ; la copie repart en brouillon, à revérifier. */
  async duplicateItem(id: string): Promise<WorkItem> {
    await delay()
    const source = items.find((i) => i.id === id)
    if (!source) throw new Error('Ouvrage introuvable')
    let n = 2
    while (items.some((i) => i.code === `${source.code}-${n}`)) n++
    const copy: WorkItem = {
      ...source,
      id: crypto.randomUUID(),
      code: `${source.code}-${n}`,
      components: source.components.map((c) => ({ ...c, id: crypto.randomUUID() })),
      recipeStatus: 'brouillon',
      validatedBy: undefined,
      validatedAt: undefined,
      isDemo: false,
    }
    items = [...items, copy]
    return copy
  },

  async setItemActive(id: string, active: boolean): Promise<void> {
    await delay()
    items = items.map((i) => (i.id === id ? { ...i, active } : i))
  },

  /** Toute modification de la recette l'annule comme validée : elle doit être revérifiée. */
  async saveRecipe(id: string, components: RecipeComponent[]): Promise<WorkItem> {
    await delay()
    const current = items.find((i) => i.id === id)
    if (!current) throw new Error('Ouvrage introuvable')
    const updated: WorkItem = { ...current, components, recipeStatus: 'brouillon', validatedBy: undefined, validatedAt: undefined }
    items = items.map((i) => (i.id === id ? updated : i))
    return updated
  },

  async setRecipeStatus(id: string, status: RecipeStatus): Promise<WorkItem> {
    await delay()
    const current = items.find((i) => i.id === id)
    if (!current) throw new Error('Ouvrage introuvable')
    if (status === 'validee' && current.components.length === 0) throw new Error('Une recette vide ne peut pas être validée.')
    const updated: WorkItem = {
      ...current,
      recipeStatus: status,
      validatedBy: status === 'validee' ? CURRENT_USER : undefined,
      validatedAt: status === 'validee' ? today() : undefined,
    }
    items = items.map((i) => (i.id === id ? updated : i))
    return updated
  },
}

/** Serveur Laravel si VITE_API_URL est renseignée, sinon service simulé en mémoire. */
export const worksService: WorksService = isApiMode ? apiWorksService : mockWorksService