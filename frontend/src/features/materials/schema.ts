import { z } from 'zod'
import type { SelectOption } from '../../components/ui'
import { parseAr } from '../../lib/money'
import { todayIso } from '../../lib/pricing'
import { convert, parseQty, UNITS, type Unit } from '../../lib/units'
import type { Material, MaterialInput, PriceInput, PriceSource } from '../../types/catalog'

export const MATERIAL_CATEGORIES = [
  'Liants',
  'Granulats',
  'Maçonnerie',
  'Ferraillage',
  'Bois',
  'Couverture',
  'Menuiserie',
  'Plomberie',
  'Électricité',
  'Revêtements',
  'Peinture',
  'Quincaillerie',
  'Autre',
] as const

export const CATEGORY_OPTIONS: readonly SelectOption[] = MATERIAL_CATEGORIES.map((c) => ({ value: c, label: c }))

/** Unités de matériaux : le temps (h, j) et le forfait relèvent de la main-d'œuvre et des prestations. */
const MATERIAL_UNITS = ['m', 'm2', 'm3', 'kg', 't', 'u', 'sac', 'L'] as const

export const UNIT_OPTIONS: readonly SelectOption[] = MATERIAL_UNITS.map((u) => ({
  value: u,
  label: `${UNITS[u].label} (${UNITS[u].symbol})`,
}))

export const PRICE_SOURCE_LABEL: Record<PriceSource, string> = {
  devis_fournisseur: 'Devis fournisseur',
  facture: 'Facture d’achat',
  marche: 'Relevé de marché',
  estimation: 'Estimation',
}

export const PRICE_SOURCE_OPTIONS: readonly SelectOption[] = (Object.keys(PRICE_SOURCE_LABEL) as PriceSource[]).map(
  (value) => ({ value, label: PRICE_SOURCE_LABEL[value] }),
)

/** Faut-il demander un facteur ? Oui si les unités diffèrent et qu'aucune conversion universelle n'existe. */
export const needsFactor = (purchase: Unit, use: Unit): boolean => purchase !== use && !convert(1, purchase, use).ok

// ---------------------------------------------------------------------------
// Matériau
// ---------------------------------------------------------------------------

export const materialFormSchema = z
  .object({
    name: z.string().trim().min(2, 'Saisissez le nom du matériau'),
    category: z.string().min(1, 'Choisissez une catégorie'),
    specification: z.string().trim().optional(),
    brand: z.string().trim().optional(),
    purchaseUnit: z.enum(MATERIAL_UNITS),
    useUnit: z.enum(MATERIAL_UNITS),
    factor: z.string().trim().optional(),
  })
  .superRefine((v, ctx) => {
    if (!needsFactor(v.purchaseUnit, v.useUnit)) return
    const f = parseQty(v.factor ?? '')
    if (!f.ok || f.value <= 0) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Indiquez le facteur de conversion', path: ['factor'] })
    }
  })

export type MaterialFormValues = z.infer<typeof materialFormSchema>

export const EMPTY_MATERIAL_FORM: MaterialFormValues = {
  name: '',
  category: '',
  specification: '',
  brand: '',
  purchaseUnit: 'u',
  useUnit: 'u',
  factor: '',
}

export function toMaterialFormValues(m: Material): MaterialFormValues {
  const c = m.conversions.find((x) => x.from === m.purchaseUnit && x.to === m.useUnit)
  return {
    name: m.name,
    category: m.category,
    specification: m.specification ?? '',
    brand: m.brand ?? '',
    purchaseUnit: m.purchaseUnit as MaterialFormValues['purchaseUnit'],
    useUnit: m.useUnit as MaterialFormValues['useUnit'],
    factor: c ? String(c.factor).replace('.', ',') : '',
  }
}

const opt = (s?: string) => (s && s.trim() !== '' ? s.trim() : undefined)

export function toMaterialInput(v: MaterialFormValues): MaterialInput {
  const factor = parseQty(v.factor ?? '')
  return {
    name: v.name.trim(),
    category: v.category,
    specification: opt(v.specification),
    brand: opt(v.brand),
    purchaseUnit: v.purchaseUnit,
    useUnit: v.useUnit,
    conversions:
      needsFactor(v.purchaseUnit, v.useUnit) && factor.ok
        ? [{ from: v.purchaseUnit, to: v.useUnit, factor: factor.value }]
        : [],
  }
}

// ---------------------------------------------------------------------------
// Prix
// ---------------------------------------------------------------------------

export const priceFormSchema = z.object({
  price: z
    .string()
    .trim()
    .min(1, 'Prix requis')
    .superRefine((v, ctx) => {
      const r = parseAr(v)
      if (!r.ok || r.value <= 0) ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Prix invalide' })
    }),
  effectiveDate: z.string().min(1, 'Date d’effet requise'),
  supplierId: z.string(),
  region: z.string().trim().min(2, 'Indiquez la région ou la ville'),
  source: z.enum(['devis_fournisseur', 'facture', 'marche', 'estimation']),
  sourceNote: z.string().trim().optional(),
})

export type PriceFormValues = z.infer<typeof priceFormSchema>

export const emptyPriceForm = (): PriceFormValues => ({
  price: '',
  effectiveDate: todayIso(),
  supplierId: 'none',
  region: '',
  source: 'devis_fournisseur',
  sourceNote: '',
})

export function toPriceInput(v: PriceFormValues, suppliers: ReadonlyArray<{ id: string; name: string }> = []): PriceInput {
  const p = parseAr(v.price)
  const supplier = suppliers.find((x) => x.id === v.supplierId)
  return {
    price: p.ok ? p.value : 0,
    effectiveDate: v.effectiveDate,
    supplierId: supplier?.id,
    supplier: supplier?.name,
    region: v.region.trim(),
    source: v.source,
    sourceNote: opt(v.sourceNote),
  }
}