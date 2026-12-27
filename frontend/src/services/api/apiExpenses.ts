/**
 * Dépenses via l'API Laravel. Mêmes signatures que le service simulé.
 *
 * Le serveur est la référence : il attribue les identifiants, l'auteur et la date d'enregistrement, refuse un montant
 * non entier ou nul, fixe le projet d'après l'adresse (une dépense ne change jamais de projet), n'accepte plus d'écriture
 * sur un projet archivé, et retire une dépense par suppression logique. Le budget et les écarts (suivi) restent
 * calculés dans le navigateur à partir de ces dépenses et des devis ; le serveur sait aussi les calculer
 * (GET /projects/{id}/tracking), ce que les rapports utiliseront.
 */
import type { Expense, ExpenseInput, ExpensesService } from '../../types/expense'
import { api } from './httpClient'

const body = (i: ExpenseInput) => ({
  label: i.label,
  category: i.category,
  lot: i.lot,
  amount: i.amount,
  date: i.date,
  state: i.state,
  supplier: i.supplier,
  reference: i.reference,
  note: i.note,
})

export const apiExpensesService: ExpensesService = {
  async listAll() {
    const res = await api.get<{ data: Expense[] }>('/expenses')
    return res.data
  },

  async list(projectId) {
    const res = await api.get<{ data: Expense[] }>(`/projects/${encodeURIComponent(projectId)}/expenses`)
    return res.data
  },

  async create(input) {
    const res = await api.post<{ data: Expense }>(`/projects/${encodeURIComponent(input.projectId)}/expenses`, body(input))
    return res.data
  },

  async update(id, input) {
    const res = await api.put<{ data: Expense }>(`/expenses/${encodeURIComponent(id)}`, body(input))
    return res.data
  },

  async remove(id) {
    await api.delete<void>(`/expenses/${encodeURIComponent(id)}`)
  },
}