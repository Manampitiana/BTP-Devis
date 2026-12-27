import { z } from 'zod'
import type { SelectOption } from '../../components/ui'
import { parseAr, percentOf, type Ariary } from '../../lib/money'
import { parseQty } from '../../lib/units'
import type { InvoiceKind, PaymentMethod } from '../../types/invoice'

export const KIND_LABEL: Record<InvoiceKind, string> = {
  acompte: 'Acompte',
  intermediaire: 'Facture intermédiaire',
  solde: 'Solde',
}

export const KIND_OPTIONS: readonly SelectOption[] = (Object.keys(KIND_LABEL) as InvoiceKind[]).map((value) => ({
  value,
  label: KIND_LABEL[value],
}))

export const PAYMENT_METHOD_LABEL: Record<PaymentMethod, string> = {
  especes: 'Espèces',
  virement: 'Virement bancaire',
  cheque: 'Chèque',
  mobile_money: 'Mobile money',
}

export const PAYMENT_METHOD_OPTIONS: readonly SelectOption[] = (Object.keys(PAYMENT_METHOD_LABEL) as PaymentMethod[]).map(
  (value) => ({ value, label: PAYMENT_METHOD_LABEL[value] }),
)

const moneyText = (required: string) =>
  z
    .string()
    .trim()
    .min(1, required)
    .superRefine((v, ctx) => {
      const r = parseAr(v)
      if (!r.ok || r.value <= 0) ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Montant invalide' })
    })

// ---------------------------------------------------------------------------
// Création
// ---------------------------------------------------------------------------

export const createInvoiceSchema = z
  .object({
    estimateId: z.string().min(1, 'Choisissez un devis accepté'),
    kind: z.enum(['acompte', 'intermediaire', 'solde']),
    mode: z.enum(['montant', 'pourcentage']),
    value: z.string().optional(),
    label: z.string().trim().optional(),
    notes: z.string().trim().optional(),
  })
  .superRefine((v, ctx) => {
    if (v.kind === 'solde') return
    const r = v.mode === 'montant' ? parseAr(v.value ?? '') : parseQty(v.value ?? '')
    if (!r.ok || r.value <= 0 || (v.mode === 'pourcentage' && r.value > 100)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: v.mode === 'montant' ? 'Montant invalide' : 'Pourcentage invalide (0 à 100)',
        path: ['value'],
      })
    }
  })

export type CreateInvoiceValues = z.infer<typeof createInvoiceSchema>

/** Montant de la facture : tout le reste pour un solde, sinon un montant ou un pourcentage du devis. */
export function computeInvoiceAmount(
  v: { kind?: InvoiceKind; mode?: 'montant' | 'pourcentage'; value?: string },
  total: Ariary,
  remaining: Ariary,
): Ariary | undefined {
  if (v.kind === 'solde') return remaining
  if (v.mode === 'montant') {
    const r = parseAr(v.value ?? '')
    return r.ok ? r.value : undefined
  }
  const r = parseQty(v.value ?? '')
  return r.ok && r.value <= 100 ? percentOf(total, r.value) : undefined
}

// ---------------------------------------------------------------------------
// Modification d'un brouillon
// ---------------------------------------------------------------------------

export const invoiceEditSchema = z
  .object({
    label: z.string().trim().min(2, 'Saisissez le libellé'),
    amount: moneyText('Montant requis'),
    issueDate: z.string().optional(),
    dueDate: z.string().optional(),
    notes: z.string().trim().optional(),
  })
  .refine((v) => !v.issueDate || !v.dueDate || v.dueDate >= v.issueDate, {
    message: 'L’échéance ne peut pas précéder l’émission',
    path: ['dueDate'],
  })

export type InvoiceEditValues = z.infer<typeof invoiceEditSchema>

// ---------------------------------------------------------------------------
// Paiement
// ---------------------------------------------------------------------------

export const paymentSchema = z.object({
  amount: moneyText('Montant requis'),
  date: z.string().min(1, 'Date requise'),
  method: z.enum(['especes', 'virement', 'cheque', 'mobile_money']),
  reference: z.string().trim().optional(),
  note: z.string().trim().optional(),
  status: z.enum(['confirme', 'en_attente']),
})

export type PaymentValues = z.infer<typeof paymentSchema>

export const opt = (s?: string): string | undefined => (s && s.trim() !== '' ? s.trim() : undefined)