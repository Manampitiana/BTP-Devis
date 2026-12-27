import { z } from 'zod'
import type { SelectOption } from '../../components/ui'
import { STATUSES } from '../../lib/status'
import { parseQty } from '../../lib/units'
import type { Project, ProjectInput, ProjectType } from '../../types/project'

export const PROJECT_TYPE_LABEL: Record<ProjectType, string> = {
  construction_neuve: 'Construction neuve',
  renovation: 'Rénovation',
  extension: 'Extension',
}

export const PROJECT_TYPE_OPTIONS: readonly SelectOption[] = (Object.keys(PROJECT_TYPE_LABEL) as ProjectType[]).map(
  (value) => ({ value, label: PROJECT_TYPE_LABEL[value] }),
)

export const PROJECT_STATUS_OPTIONS: readonly SelectOption[] = Object.entries(STATUSES.projet).map(
  ([value, info]) => ({ value, label: info.label }),
)

/** Champ numérique saisi en texte (virgule acceptée) : vide autorisé, sinon valeur positive bornée. */
const numberText = (label: string, max: number, integer = false) =>
  z
    .string()
    .trim()
    .optional()
    .superRefine((v, ctx) => {
      if (!v) return
      const r = parseQty(v)
      if (!r.ok || r.value <= 0 || r.value > max || (integer && !Number.isInteger(r.value))) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: `${label} invalide` })
      }
    })

export const projectFormSchema = z
  .object({
    name: z.string().trim().min(3, 'Saisissez le nom du projet'),
    type: z.enum(['construction_neuve', 'renovation', 'extension']),
    clientId: z.string().min(1, 'Choisissez un client'),
    description: z.string().trim().optional(),
    siteAddress: z.string().trim().min(3, 'Saisissez l’adresse du chantier'),
    surfaceM2: numberText('Surface', 100000),
    levels: numberText('Nombre de niveaux', 50, true),
    plannedStart: z.string().optional(),
    plannedEnd: z.string().optional(),
    manager: z.string().trim().optional(),
  })
  .refine((v) => !v.plannedStart || !v.plannedEnd || v.plannedEnd >= v.plannedStart, {
    message: 'La fin ne peut pas précéder le début',
    path: ['plannedEnd'],
  })

export type ProjectFormValues = z.infer<typeof projectFormSchema>

export const EMPTY_PROJECT_FORM: ProjectFormValues = {
  name: '',
  type: 'construction_neuve',
  clientId: '',
  description: '',
  siteAddress: '',
  surfaceM2: '',
  levels: '',
  plannedStart: '',
  plannedEnd: '',
  manager: '',
}

export function toProjectFormValues(p: Project): ProjectFormValues {
  return {
    name: p.name,
    type: p.type,
    clientId: p.clientId,
    description: p.description ?? '',
    siteAddress: p.siteAddress,
    surfaceM2: p.surfaceM2 !== undefined ? String(p.surfaceM2).replace('.', ',') : '',
    levels: p.levels !== undefined ? String(p.levels) : '',
    plannedStart: p.plannedStart ?? '',
    plannedEnd: p.plannedEnd ?? '',
    manager: p.manager ?? '',
  }
}

const opt = (s?: string) => (s && s.trim() !== '' ? s.trim() : undefined)

function num(s?: string): number | undefined {
  if (!s) return undefined
  const r = parseQty(s)
  return r.ok ? r.value : undefined
}

export function toProjectInput(v: ProjectFormValues): ProjectInput {
  return {
    name: v.name.trim(),
    type: v.type,
    clientId: v.clientId,
    description: opt(v.description),
    siteAddress: v.siteAddress.trim(),
    surfaceM2: num(v.surfaceM2),
    levels: num(v.levels),
    plannedStart: opt(v.plannedStart),
    plannedEnd: opt(v.plannedEnd),
    manager: opt(v.manager),
  }
}