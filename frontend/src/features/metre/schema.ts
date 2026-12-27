import { z } from 'zod'
import { computeMetre, METRE_METHODS, type MetreComputation } from '../../lib/metre'
import type { Result } from '../../lib/result'
import { parseQty } from '../../lib/units'
import type { MetreInputs, MetreLine, MetreMethod } from '../../types/metre'
import type { Room } from '../../types/structure'
import type { WorkItem } from '../../types/works'

const METHODS = ['room_floor_area', 'room_wall_area', 'room_volume', 'room_perimeter', 'rect_area', 'box_volume', 'manual'] as const

export const metreLineSchema = z
  .object({
    workItemId: z.string().min(1, 'Choisissez un ouvrage'),
    method: z.enum(METHODS),
    roomId: z.string().optional(),
    length: z.string().optional(),
    width: z.string().optional(),
    height: z.string().optional(),
    value: z.string().optional(),
    note: z.string().trim().optional(),
    status: z.enum(['brouillon', 'calculee', 'a_verifier', 'validee', 'rejetee']),
  })
  .superRefine((v, ctx) => {
    const spec = METRE_METHODS[v.method]
    if (spec.needsRoom && !v.roomId) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Choisissez une pièce', path: ['roomId'] })
    }
    for (const f of spec.fields) {
      const r = parseQty(v[f] ?? '')
      const max = f === 'value' ? 10_000_000 : 1000
      if (!r.ok || r.value <= 0 || r.value > max) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: f === 'value' ? 'Quantité invalide' : 'Dimension invalide', path: [f] })
      }
    }
  })

export type MetreFormValues = z.infer<typeof metreLineSchema>

export const emptyMetreForm = (): MetreFormValues => ({
  workItemId: '',
  method: 'manual',
  roomId: '',
  length: '',
  width: '',
  height: '',
  value: '',
  note: '',
  status: 'brouillon',
})

const text = (n?: number) => (n === undefined ? '' : String(n).replace('.', ','))

export const toMetreFormValues = (l: MetreLine): MetreFormValues => ({
  workItemId: l.workItemId,
  method: l.method,
  roomId: l.roomId ?? '',
  length: text(l.inputs.length),
  width: text(l.inputs.width),
  height: text(l.inputs.height),
  value: text(l.inputs.value),
  note: l.note ?? '',
  status: l.status,
})

const num = (s?: string): number | undefined => {
  if (!s) return undefined
  const r = parseQty(s)
  return r.ok && r.value > 0 ? r.value : undefined
}

/** Ne garde que les champs utiles à la méthode choisie. */
export function toInputs(v: { method?: MetreMethod; length?: string; width?: string; height?: string; value?: string }): MetreInputs {
  if (!v.method) return {}
  const inputs: MetreInputs = {}
  for (const f of METRE_METHODS[v.method].fields) inputs[f] = num(v[f])
  return inputs
}

/** Calcule à partir de la saisie ; null tant qu'il manque une donnée. */
export function computeFromValues(
  v: { workItemId?: string; method?: MetreMethod; roomId?: string; length?: string; width?: string; height?: string; value?: string },
  items: readonly WorkItem[],
  rooms: readonly Room[],
): Result<MetreComputation> | null {
  const item = items.find((i) => i.id === v.workItemId)
  if (!item || !v.method) return null
  const spec = METRE_METHODS[v.method]
  const inputs = toInputs(v)
  if (spec.fields.some((f) => !inputs[f])) return null
  const room = rooms.find((r) => r.id === v.roomId)
  if (spec.needsRoom && !room) return null
  return computeMetre(v.method, inputs, { unit: item.unit, room, structural: item.structural })
}