import { z } from 'zod'
import type { SelectOption } from '../../components/ui'
import { openingsArea, type OpeningDims, type RoomDims } from '../../lib/rooms'
import { STATUSES } from '../../lib/status'
import { parseQty } from '../../lib/units'
import type { MeasureSource, MeasurementStatus, Room, RoomInput } from '../../types/structure'

export const SOURCE_LABEL: Record<MeasureSource, string> = {
  releve_chantier: 'Relevé sur chantier',
  plan: 'Plan',
  client: 'Indication du client',
  estimation: 'Estimation',
}

export const SOURCE_OPTIONS: readonly SelectOption[] = (Object.keys(SOURCE_LABEL) as MeasureSource[]).map((value) => ({
  value,
  label: SOURCE_LABEL[value],
}))

export const MEASURE_STATUS_OPTIONS: readonly SelectOption[] = Object.entries(STATUSES.mesure).map(([value, info]) => ({
  value,
  label: info.label,
}))

const positive = (label: string, max: number, integer = false) =>
  z
    .string()
    .trim()
    .min(1, `${label} requise`)
    .superRefine((v, ctx) => {
      const r = parseQty(v)
      if (!r.ok || r.value <= 0 || r.value > max || (integer && !Number.isInteger(r.value))) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: `${label} invalide` })
      }
    })

const openingSchema = z.object({
  label: z.string().trim().optional(),
  width: positive('Largeur', 20),
  height: positive('Hauteur', 10),
  quantity: positive('Quantité', 99, true),
})

type DimsSource = {
  length?: string
  width?: string
  height?: string
  openings?: ReadonlyArray<{ width?: string; height?: string; quantity?: string } | undefined>
}

function positiveNumber(s?: string): number | undefined {
  if (!s) return undefined
  const r = parseQty(s)
  return r.ok && r.value > 0 ? r.value : undefined
}

/** Convertit la saisie en dimensions exploitables ; null tant que longueur, largeur ou hauteur est invalide. */
export function toDims(v: DimsSource): RoomDims | null {
  const length = positiveNumber(v.length)
  const width = positiveNumber(v.width)
  const height = positiveNumber(v.height)
  if (!length || !width || !height) return null
  const openings: OpeningDims[] = []
  for (const o of v.openings ?? []) {
    const w = positiveNumber(o?.width)
    const h = positiveNumber(o?.height)
    const q = positiveNumber(o?.quantity)
    if (w && h && q) openings.push({ width: w, height: h, quantity: q })
  }
  return { length, width, height, openings }
}

export const roomFormSchema = z
  .object({
    name: z.string().trim().min(2, 'Saisissez le nom de la pièce'),
    levelId: z.string().min(1, 'Choisissez un niveau'),
    length: positive('Longueur', 200),
    width: positive('Largeur', 200),
    height: positive('Hauteur', 20),
    openings: z.array(openingSchema),
    source: z.enum(['releve_chantier', 'plan', 'client', 'estimation']),
    sourceNote: z.string().trim().optional(),
    status: z.enum(['brouillon', 'calculee', 'a_verifier', 'validee', 'rejetee']),
  })
  .refine(
    (v) => {
      const d = toDims(v)
      if (!d) return true
      return openingsArea(d.openings) <= 2 * (d.length + d.width) * d.height
    },
    { message: 'Les ouvertures dépassent la surface des murs', path: ['openings'] },
  )

export type RoomFormValues = z.infer<typeof roomFormSchema>

export const emptyRoomForm = (levelId: string): RoomFormValues => ({
  name: '',
  levelId,
  length: '',
  width: '',
  height: '2,80',
  openings: [],
  source: 'releve_chantier',
  sourceNote: '',
  status: 'brouillon',
})

const text = (n: number) => String(n).replace('.', ',')

export function toRoomFormValues(r: Room): RoomFormValues {
  return {
    name: r.name,
    levelId: r.levelId,
    length: text(r.length),
    width: text(r.width),
    height: text(r.height),
    openings: r.openings.map((o) => ({
      label: o.label,
      width: text(o.width),
      height: text(o.height),
      quantity: String(o.quantity),
    })),
    source: r.source,
    sourceNote: r.sourceNote ?? '',
    status: r.status,
  }
}

const n = (s: string) => {
  const r = parseQty(s)
  return r.ok ? r.value : 0
}

export function toRoomInput(v: RoomFormValues, projectId: string): RoomInput {
  return {
    projectId,
    levelId: v.levelId,
    name: v.name.trim(),
    length: n(v.length),
    width: n(v.width),
    height: n(v.height),
    openings: v.openings.map((o) => ({
      id: crypto.randomUUID(),
      label: o.label?.trim() || 'Ouverture',
      width: n(o.width),
      height: n(o.height),
      quantity: n(o.quantity),
    })),
    source: v.source,
    sourceNote: v.sourceNote?.trim() || undefined,
    status: v.status as MeasurementStatus,
  }
}