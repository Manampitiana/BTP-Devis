import type { Ariary, CostCategory } from '../lib/money'

/**
 * Engagé : commande ou promesse de paiement, pas encore payée.
 * Dépensé : argent réellement sorti. Le suivi distingue les deux (cahier des charges, 5.13).
 */
export type ExpenseState = 'engage' | 'depense'

export interface Expense {
  id: string
  projectId: string
  category: CostCategory
  /** Nom du lot du devis auquel la dépense se rattache. Absent : hors lot. */
  lot?: string
  label: string
  amount: Ariary
  /** AAAA-MM-JJ */
  date: string
  supplier?: string
  /** Numéro de la facture ou du bon de commande du fournisseur. */
  reference?: string
  state: ExpenseState
  note?: string
  recordedBy: string
  recordedAt: string
  isDemo: boolean
}

export type ExpenseInput = Omit<Expense, 'id' | 'recordedBy' | 'recordedAt' | 'isDemo'>


/** Contrat commun au service simulé et au service qui parle à l'API Laravel. */
export interface ExpensesService {
  /** Toutes les dépenses, tous projets confondus (rapports). */
  listAll(): Promise<Expense[]>
  list(projectId: string): Promise<Expense[]>
  create(input: ExpenseInput): Promise<Expense>
  /** Le contenu remplace les champs : un champ facultatif omis est effacé. Le projet ne change pas. */
  update(id: string, input: ExpenseInput): Promise<Expense>
  /** Retire la dépense du suivi (suppression logique côté serveur). */
  remove(id: string): Promise<void>
}