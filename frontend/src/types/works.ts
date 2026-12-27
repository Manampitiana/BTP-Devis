import type { Unit } from '../lib/units'

/** Classement par phase (cahier des charges, 5.6). */
export type WorkPhase = 'preparation' | 'terrassement' | 'gros_oeuvre' | 'second_oeuvre' | 'finition' | 'exterieur'

/** Un lot de travaux. */
export interface WorkCategory {
  id: string
  code: string
  name: string
  phase: WorkPhase
  order: number
  active: boolean
}

export type WorkCategoryInput = Pick<WorkCategory, 'code' | 'name' | 'phase'>

/** Une recette n'est utilisable dans un devis que lorsqu'elle est validée par une personne qualifiée. */
export type RecipeStatus = 'brouillon' | 'a_verifier' | 'validee'

/** Un composant de recette : quantité de matériau par unité d'ouvrage, perte comprise à part. */
export interface RecipeComponent {
  id: string
  materialId: string
  /** Exprimée dans l'unité d'usage du matériau. */
  quantityPerUnit: number
  /** Taux de perte en %, documenté par l'entreprise, jamais imposé. */
  lossPct: number
  technicalRef?: string
}

export interface WorkItem {
  id: string
  code: string
  name: string
  categoryId: string
  unit: Unit
  /** Méthode de métré documentée (cahier des charges, 6.3). */
  measureMethod: string
  /** Ouvrage structurel ou sensible : toute quantité de métré exige une validation humaine. */
  structural: boolean
  description?: string
  components: RecipeComponent[]
  recipeStatus: RecipeStatus
  validatedBy?: string
  validatedAt?: string
  active: boolean
  isDemo: boolean
}

export type WorkItemInput = Pick<WorkItem, 'code' | 'name' | 'categoryId' | 'unit' | 'measureMethod' | 'structural' | 'description'>

export interface WorkQuery {
  search?: string
  categoryId?: string
  includeInactive?: boolean
}

/** Contrat commun au service simulé et au service qui parle à l'API Laravel. */
export interface WorksService {
  /** Tous les lots, désactivés compris. */
  listCategories(): Promise<WorkCategory[]>
  createCategory(input: WorkCategoryInput): Promise<WorkCategory>
  updateCategory(id: string, input: WorkCategoryInput): Promise<WorkCategory>
  setCategoryActive(id: string, active: boolean): Promise<void>
  listItems(query?: WorkQuery): Promise<WorkItem[]>
  getItem(id: string): Promise<WorkItem | null>
  createItem(input: WorkItemInput): Promise<WorkItem>
  updateItem(id: string, input: WorkItemInput): Promise<WorkItem>
  /** La copie repart en brouillon, à revérifier. */
  duplicateItem(id: string): Promise<WorkItem>
  setItemActive(id: string, active: boolean): Promise<void>
  /** Enregistre la recette d'un bloc ; elle repasse en brouillon (toute modification annule la validation). */
  saveRecipe(id: string, components: RecipeComponent[]): Promise<WorkItem>
  /** Valider une recette, ou retirer sa validation, demande le droit « valider » le catalogue. */
  setRecipeStatus(id: string, status: RecipeStatus): Promise<WorkItem>
}