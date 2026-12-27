import { z } from 'zod'
import type { SelectOption } from '../../components/ui'
import { parseAr } from '../../lib/money'
import type { Expense, ExpenseInput } from '../../types/expense'

export const NO_LOT_VALUE = 'none'

export const STATE_OPTIONS: readonly SelectOption[] = [
  { value: 'depense', label: 'Dépensé (argent sorti)' },
  { value: 'engage', label: 'Engagé (commande, pas encore payé)' },
]

export const expenseSchema = z.object({
  label: z.string().trim().min(2, 'Saisissez le libellé'),
  category: z.enum(['materiaux', 'main_oeuvre', 'transport', 'materiel', 'sous_traitance']),
  lot: z.string(),
  amount: z
    .string()
    .trim()
    .min(1, 'Montant requis')
    .superRefine((v, ctx) => {
      const r = parseAr(v)
      if (!r.ok || r.value <= 0) ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Montant invalide' })
    }),
  date: z.string().min(1, 'Date requise'),
  state: z.enum(['engage', 'depense']),
  supplier: z.string().trim().optional(),
  reference: z.string().trim().optional(),
  note: z.string().trim().optional(),
})

export type ExpenseFormValues = z.infer<typeof expenseSchema>

export const emptyExpenseForm = (date: string): ExpenseFormValues => ({
  label: '',
  category: 'materiaux',
  lot: NO_LOT_VALUE,
  amount: '',
  date,
  state: 'depense',
  supplier: '',
  reference: '',
  note: '',
})

export const toExpenseFormValues = (e: Expense): ExpenseFormValues => ({
  label: e.label,
  category: e.category,
  lot: e.lot ?? NO_LOT_VALUE,
  amount: String(e.amount),
  date: e.date,
  state: e.state,
  supplier: e.supplier ?? '',
  reference: e.reference ?? '',
  note: e.note ?? '',
})

const opt = (s?: string) => (s && s.trim() !== '' ? s.trim() : undefined)

export function toExpenseInput(v: ExpenseFormValues, projectId: string): ExpenseInput {
  const amount = parseAr(v.amount)
  return {
    projectId,
    category: v.category,
    lot: v.lot === NO_LOT_VALUE ? undefined : v.lot,
    label: v.label.trim(),
    amount: amount.ok ? amount.value : 0,
    date: v.date,
    state: v.state,
    supplier: opt(v.supplier),
    reference: opt(v.reference),
    note: opt(v.note),
  }
}