/**
 * Service Dépenses : simulé en mémoire, ou branché sur l'API Laravel (/api/v1/projects/{id}/expenses, /expenses)
 * quand VITE_API_URL est renseignée. Même contrat dans les deux cas. Les dépenses de démonstration sont FICTIVES ; leurs
 * identifiants sont ceux du seeder Laravel (DemoExpensesSeeder).
 */
import type { Expense, ExpenseInput, ExpensesService } from '../types/expense'
import { apiExpensesService } from './api/apiExpenses'
import { isApiMode } from './api/httpClient'

const delay = (ms = 250) => new Promise<void>((resolve) => window.setTimeout(resolve, ms))
const today = () => new Date().toISOString().slice(0, 10)
const CURRENT_USER = 'Utilisateur démo'

const demo = (n: number, e: Pick<Expense, 'category' | 'label' | 'amount' | 'date' | 'state'> & Partial<Expense>): Expense => ({
  id: `d3b30000-0000-4000-8000-${String(n).padStart(12, '0')}`,
  projectId: 'd3a20000-0000-4000-8000-000000000003',
  lot: 'Rénovation',
  recordedBy: 'Njaka Rabe',
  recordedAt: e.date,
  isDemo: true,
  ...e,
})

let expenses: Expense[] = [
  demo(1, { category: 'materiaux', label: 'Tôles et charpente, acompte fournisseur', amount: 2500000, date: '2026-11-08', state: 'depense', supplier: 'Quincaillerie démo B', reference: 'FA-114' }),
  demo(2, { category: 'materiaux', label: 'Carrelage, première livraison', amount: 1400000, date: '2026-11-14', state: 'depense', supplier: 'Revêtements démo' }),
  demo(3, { category: 'sous_traitance', label: 'Plombier, avance sur travaux', amount: 600000, date: '2026-11-16', state: 'depense' }),
  demo(4, { category: 'materiaux', label: 'Carrelage, solde de la commande', amount: 1900000, date: '2026-11-19', state: 'engage', supplier: 'Revêtements démo', reference: 'BC-022' }),
  demo(5, { category: 'main_oeuvre', label: 'Main-d’œuvre, toiture', amount: 800000, date: '2026-11-18', state: 'depense', note: 'Non prévu au devis.' }),
]

const mockExpensesService: ExpensesService = {
  /** Toutes les dépenses, tous projets confondus (rapports). */
  async listAll(): Promise<Expense[]> {
    await delay()
    return [...expenses]
  },

  async list(projectId: string): Promise<Expense[]> {
    await delay()
    return expenses.filter((e) => e.projectId === projectId).sort((a, b) => b.date.localeCompare(a.date))
  },

  async create(input: ExpenseInput): Promise<Expense> {
    await delay()
    const expense: Expense = { ...input, id: crypto.randomUUID(), recordedBy: CURRENT_USER, recordedAt: today(), isDemo: false }
    expenses = [...expenses, expense]
    return expense
  },

  async update(id: string, input: ExpenseInput): Promise<Expense> {
    await delay()
    const current = expenses.find((e) => e.id === id)
    if (!current) throw new Error('Dépense introuvable')
    const updated = { ...current, ...input, recordedBy: CURRENT_USER, recordedAt: today() }
    expenses = expenses.map((e) => (e.id === id ? updated : e))
    return updated
  },

  async remove(id: string): Promise<void> {
    await delay()
    expenses = expenses.filter((e) => e.id !== id)
  },
}

/** Serveur Laravel si VITE_API_URL est renseignée, sinon service simulé en mémoire. */
export const expensesService: ExpensesService = isApiMode ? apiExpensesService : mockExpensesService