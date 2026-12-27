import { z } from 'zod'
import type { SelectOption } from '../../components/ui'
import { parseAr, type CostCategory } from '../../lib/money'
import { parseQty } from '../../lib/units'
import { positiveText } from '../../lib/zod'
import type { EstimateLine } from '../../types/estimate'

export const COST_CATEGORY_LABEL: Record<CostCategory, string> = {
  materiaux: 'Matériaux',
  main_oeuvre: 'Main-d’œuvre',
  transport: 'Transport',
  materiel: 'Matériel',
  sous_traitance: 'Sous-traitance',
}

export const COST_CATEGORY_OPTIONS: readonly SelectOption[] = (Object.keys(COST_CATEGORY_LABEL) as CostCategory[]).map((value) => ({
  value,
  label: COST_CATEGORY_LABEL[value],
}))

const UNITS_ALL = ['m', 'm2', 'm3', 'kg', 't', 'u', 'sac', 'L', 'h', 'j', 'forfait'] as const

export const lineFormSchema = z.object({
  laborRateId: z.string().optional(),
  code: z.string().trim().optional(),
  designation: z.string().trim().min(2, 'Saisissez la désignation'),
  unit: z.enum(UNITS_ALL),
  quantity: positiveText('Quantité requise', 'Quantité invalide', 10_000_000),
  unitPrice: z
    .string()
    .trim()
    .min(1, 'Prix requis (0 si à définir)')
    .superRefine((v, ctx) => {
      const r = parseAr(v)
      if (!r.ok || r.value < 0) ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Prix invalide' })
    }),
  category: z.enum(['materiaux', 'main_oeuvre', 'transport', 'materiel', 'sous_traitance']),
  /** Case « j'ai vérifié cette ligne » : lève le drapeau qui bloque l'envoi. */
  verified: z.boolean(),
})
export type LineFormValues = z.infer<typeof lineFormSchema>

export const emptyLineForm = (): LineFormValues => ({
  laborRateId: 'none',
  code: '',
  designation: '',
  unit: 'u',
  quantity: '1',
  unitPrice: '',
  category: 'materiaux',
  verified: false,
})

export const toLineFormValues = (l: EstimateLine): LineFormValues => ({
  laborRateId: 'none',
  code: l.code ?? '',
  designation: l.designation,
  unit: l.unit as LineFormValues['unit'],
  quantity: String(l.quantity).replace('.', ','),
  unitPrice: String(l.unitPrice),
  category: l.category,
  verified: false,
})

export function toLine(v: LineFormValues, existing?: EstimateLine): EstimateLine {
  const q = parseQty(v.quantity)
  const p = parseAr(v.unitPrice)
  return {
    id: existing?.id ?? crypto.randomUUID(),
    code: v.code?.trim() || undefined,
    designation: v.designation.trim(),
    unit: v.unit,
    quantity: q.ok ? q.value : 0,
    unitPrice: p.ok ? p.value : 0,
    category: v.category,
    source: existing?.source ?? (v.laborRateId && v.laborRateId !== 'none' ? 'labor' : 'manual'),
    metreLineId: existing?.metreLineId,
    workItemId: existing?.workItemId,
    flag: v.verified ? undefined : existing?.flag,
  }
}

export const createEstimateSchema = z.object({
  projectId: z.string().min(1, 'Choisissez un projet'),
  title: z.string().trim().min(3, 'Saisissez l’objet du devis'),
  prefill: z.boolean(),
})
export type CreateEstimateValues = z.infer<typeof createEstimateSchema>