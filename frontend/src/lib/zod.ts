import { z } from 'zod'
import { parseQty } from './units'

/** Nombre saisi en texte (virgule acceptée) : obligatoire, strictement positif, borné. */
export const positiveText = (required: string, invalid: string, max: number, integer = false) =>
  z
    .string()
    .trim()
    .min(1, required)
    .superRefine((v, ctx) => {
      const r = parseQty(v)
      if (!r.ok || r.value <= 0 || r.value > max || (integer && !Number.isInteger(r.value))) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: invalid })
      }
    })

/** Pourcentage de 0 à 100, zéro autorisé. */
export const percentText = (required: string, invalid: string) =>
  z
    .string()
    .trim()
    .min(1, required)
    .superRefine((v, ctx) => {
      const r = parseQty(v)
      if (!r.ok || r.value > 100) ctx.addIssue({ code: z.ZodIssueCode.custom, message: invalid })
    })