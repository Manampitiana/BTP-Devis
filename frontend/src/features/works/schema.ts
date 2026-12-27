import { z } from 'zod'
import type { SelectOption } from '../../components/ui'
import { percentText, positiveText } from '../../lib/zod'
import { parseQty, UNITS } from '../../lib/units'
import type { RecipeComponent, WorkCategory, WorkCategoryInput, WorkItem, WorkItemInput, WorkPhase } from '../../types/works'

export const PHASE_LABEL: Record<WorkPhase, string> = {
  preparation: 'Préparation',
  terrassement: 'Terrassement',
  gros_oeuvre: 'Gros œuvre',
  second_oeuvre: 'Second œuvre',
  finition: 'Finition',
  exterieur: 'Extérieur',
}

export const PHASE_ORDER: readonly WorkPhase[] = ['preparation', 'terrassement', 'gros_oeuvre', 'second_oeuvre', 'finition', 'exterieur']

export const PHASE_OPTIONS: readonly SelectOption[] = PHASE_ORDER.map((value) => ({ value, label: PHASE_LABEL[value] }))

const WORK_UNITS = ['m', 'm2', 'm3', 'kg', 't', 'u', 'sac', 'L', 'h', 'j', 'forfait'] as const

export const WORK_UNIT_OPTIONS: readonly SelectOption[] = WORK_UNITS.map((u) => ({
  value: u,
  label: `${UNITS[u].label} (${UNITS[u].symbol})`,
}))

const opt = (s?: string) => (s && s.trim() !== '' ? s.trim() : undefined)
const text = (n: number) => String(n).replace('.', ',')
const num = (s: string) => {
  const r = parseQty(s)
  return r.ok ? r.value : 0
}

// ---------------------------------------------------------------------------
// Lot
// ---------------------------------------------------------------------------

export const lotFormSchema = z.object({
  code: z.string().trim().min(2, 'Code de 2 à 6 caractères').max(6, 'Code de 2 à 6 caractères'),
  name: z.string().trim().min(2, 'Saisissez le nom du lot'),
  phase: z.enum(['preparation', 'terrassement', 'gros_oeuvre', 'second_oeuvre', 'finition', 'exterieur']),
})
export type LotFormValues = z.infer<typeof lotFormSchema>
export const EMPTY_LOT_FORM: LotFormValues = { code: '', name: '', phase: 'gros_oeuvre' }

export const toLotFormValues = (c: WorkCategory): LotFormValues => ({ code: c.code, name: c.name, phase: c.phase })
export const toLotInput = (v: LotFormValues): WorkCategoryInput => ({ code: v.code.trim(), name: v.name.trim(), phase: v.phase })

// ---------------------------------------------------------------------------
// Ouvrage
// ---------------------------------------------------------------------------

export const workItemFormSchema = z.object({
  code: z.string().trim().min(2, 'Code de 2 à 12 caractères').max(12, 'Code de 2 à 12 caractères'),
  name: z.string().trim().min(3, 'Saisissez la désignation de l’ouvrage'),
  categoryId: z.string().min(1, 'Choisissez un lot'),
  unit: z.enum(WORK_UNITS),
  measureMethod: z.string().trim().min(10, 'Décrivez la méthode de métré (au moins une phrase courte)'),
  structural: z.boolean(),
  description: z.string().trim().optional(),
})
export type WorkItemFormValues = z.infer<typeof workItemFormSchema>

export const emptyWorkItemForm = (categoryId: string): WorkItemFormValues => ({
  code: '',
  name: '',
  categoryId,
  unit: 'm2',
  measureMethod: '',
  structural: false,
  description: '',
})

export const toWorkItemFormValues = (i: WorkItem): WorkItemFormValues => ({
  code: i.code,
  name: i.name,
  categoryId: i.categoryId,
  unit: i.unit as WorkItemFormValues['unit'],
  measureMethod: i.measureMethod,
  structural: i.structural,
  description: i.description ?? '',
})

export const toWorkItemInput = (v: WorkItemFormValues): WorkItemInput => ({
  code: v.code.trim(),
  name: v.name.trim(),
  categoryId: v.categoryId,
  unit: v.unit,
  measureMethod: v.measureMethod.trim(),
  structural: v.structural,
  description: opt(v.description),
})

// ---------------------------------------------------------------------------
// Recette
// ---------------------------------------------------------------------------

const componentSchema = z.object({
  materialId: z.string().min(1, 'Choisissez un matériau'),
  quantity: positiveText('Quantité requise', 'Quantité invalide', 1_000_000),
  lossPct: percentText('Perte requise (0 si aucune)', 'Perte invalide (0 à 100)'),
  technicalRef: z.string().trim().optional(),
})

export const recipeFormSchema = z
  .object({ components: z.array(componentSchema).min(1, 'Ajoutez au moins un composant') })
  .superRefine((v, ctx) => {
    const seen = new Set<string>()
    v.components.forEach((c, i) => {
      if (c.materialId && seen.has(c.materialId)) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Ce matériau est déjà dans la recette', path: ['components', i, 'materialId'] })
      }
      seen.add(c.materialId)
    })
  })

export type RecipeFormValues = z.infer<typeof recipeFormSchema>

export const toRecipeFormValues = (i: WorkItem): RecipeFormValues => ({
  components: i.components.map((c) => ({
    materialId: c.materialId,
    quantity: text(c.quantityPerUnit),
    lossPct: text(c.lossPct),
    technicalRef: c.technicalRef ?? '',
  })),
})

export const toComponents = (v: RecipeFormValues): RecipeComponent[] =>
  v.components.map((c) => ({
    id: crypto.randomUUID(),
    materialId: c.materialId,
    quantityPerUnit: num(c.quantity),
    lossPct: num(c.lossPct),
    technicalRef: opt(c.technicalRef),
  }))