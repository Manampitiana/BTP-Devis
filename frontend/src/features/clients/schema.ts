import { z } from 'zod'
import type { SelectOption } from '../../components/ui'
import type { Client, ClientInput, ClientType } from '../../types/client'

export const CLIENT_TYPE_LABEL: Record<ClientType, string> = {
  particulier: 'Particulier',
  entreprise: 'Entreprise',
}

export const CLIENT_TYPE_OPTIONS: readonly SelectOption[] = [
  { value: 'particulier', label: CLIENT_TYPE_LABEL.particulier },
  { value: 'entreprise', label: CLIENT_TYPE_LABEL.entreprise },
]

export const clientFormSchema = z
  .object({
    type: z.enum(['particulier', 'entreprise']),
    name: z.string().trim().min(2, 'Saisissez le nom du client'),
    contactName: z.string().trim().optional(),
    phone: z.string().trim().optional(),
    email: z.string().trim().email('Adresse e-mail invalide').or(z.literal('')).optional(),
    billingAddress: z.string().trim().min(3, 'Saisissez l’adresse de facturation'),
    siteAddress: z.string().trim().optional(),
    nif: z.string().trim().optional(),
    stat: z.string().trim().optional(),
  })
  .refine((v) => Boolean(v.phone || v.email), {
    message: 'Indiquez au moins un téléphone ou un e-mail',
    path: ['phone'],
  })

export type ClientFormValues = z.infer<typeof clientFormSchema>

export const EMPTY_CLIENT_FORM: ClientFormValues = {
  type: 'particulier',
  name: '',
  contactName: '',
  phone: '',
  email: '',
  billingAddress: '',
  siteAddress: '',
  nif: '',
  stat: '',
}

export function toFormValues(c: Client): ClientFormValues {
  return {
    type: c.type,
    name: c.name,
    contactName: c.contactName ?? '',
    phone: c.phone ?? '',
    email: c.email ?? '',
    billingAddress: c.billingAddress,
    siteAddress: c.siteAddress ?? '',
    nif: c.nif ?? '',
    stat: c.stat ?? '',
  }
}

const opt = (s?: string) => (s && s.trim() !== '' ? s.trim() : undefined)

/** Les champs vides deviennent absents ; un particulier n'a ni contact, ni NIF, ni STAT. */
export function toClientInput(v: ClientFormValues): ClientInput {
  const company = v.type === 'entreprise'
  return {
    type: v.type,
    name: v.name.trim(),
    contactName: company ? opt(v.contactName) : undefined,
    phone: opt(v.phone),
    email: opt(v.email),
    billingAddress: v.billingAddress.trim(),
    siteAddress: opt(v.siteAddress),
    nif: company ? opt(v.nif) : undefined,
    stat: company ? opt(v.stat) : undefined,
  }
}