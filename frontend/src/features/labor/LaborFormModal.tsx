import { errorMessage } from '../../lib/errors'
import { useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Button, Field, Modal, Select } from '../../components/ui'
import { parseAr } from '../../lib/money'
import { UNITS } from '../../lib/units'
import { laborService } from '../../services/labor'
import type { LaborRate } from '../../types/labor'

const LABOR_UNITS = ['h', 'j', 'm', 'm2', 'm3', 'u', 'forfait'] as const
const UNIT_OPTIONS = LABOR_UNITS.map((u) => ({ value: u, label: `${UNITS[u].label} (${UNITS[u].symbol})` }))

const amount = (required: string, allowZero: boolean) =>
  z
    .string()
    .trim()
    .min(1, required)
    .superRefine((v, ctx) => {
      const r = parseAr(v)
      if (!r.ok || r.value < 0 || (!allowZero && r.value === 0)) ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Montant invalide' })
    })

const schema = z.object({
  name: z.string().trim().min(2, 'Saisissez le métier ou la prestation'),
  unit: z.enum(LABOR_UNITS),
  cost: amount('Coût requis (0 si inconnu)', true),
  price: amount('Prix de vente requis', false),
})
type Values = z.infer<typeof schema>

const FORM_ID = 'labor-form'

function LaborForm({ rate, onSubmit }: { rate?: LaborRate; onSubmit: (v: Values) => void | Promise<void> }) {
  const {
    register,
    control,
    handleSubmit,
    formState: { errors },
  } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: rate
      ? { name: rate.name, unit: rate.unit as Values['unit'], cost: String(rate.cost), price: String(rate.price) }
      : { name: '', unit: 'j', cost: '', price: '' },
  })

  return (
    <form id={FORM_ID} onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
      <Field label="Métier ou prestation" error={errors.name?.message} {...register('name')} />
      <Controller
        control={control}
        name="unit"
        render={({ field }) => <Select label="Unité de tarification" value={field.value} onValueChange={field.onChange} options={UNIT_OPTIONS} />}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Coût interne" suffix="Ar" numeric hint="Ce que coûte la main-d’œuvre à l’entreprise." error={errors.cost?.message} {...register('cost')} />
        <Field label="Prix de vente" suffix="Ar" numeric hint="Ce qui est facturé au client dans le devis." error={errors.price?.message} {...register('price')} />
      </div>
    </form>
  )
}

interface LaborFormModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  rate?: LaborRate
  onSaved: (rate: LaborRate) => void
}

export function LaborFormModal({ open, onOpenChange, rate, onSaved }: LaborFormModalProps) {
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string>()

  async function handleSubmit(values: Values) {
    setSaving(true)
    setError(undefined)
    try {
      const cost = parseAr(values.cost)
      const price = parseAr(values.price)
      const input = { name: values.name.trim(), unit: values.unit, cost: cost.ok ? cost.value : 0, price: price.ok ? price.value : 0 }
      const saved = rate ? await laborService.update(rate.id, input) : await laborService.create(input)
      onSaved(saved)
      onOpenChange(false)
    } catch (e) {
      setError(errorMessage(e, 'Le tarif n’a pas pu être enregistré. Réessayez.'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title={rate ? 'Modifier le tarif' : 'Nouveau tarif de main-d’œuvre'}
      description="Les devis déjà créés gardent leurs prix : une modification n’agit que sur les nouvelles lignes."
      footer={
        <>
          <Button variant="quiet" onClick={() => onOpenChange(false)}>
            Annuler
          </Button>
          <Button type="submit" form={FORM_ID} loading={saving}>
            Enregistrer
          </Button>
        </>
      }
    >
      <LaborForm rate={rate} onSubmit={handleSubmit} />
      {error && (
        <p role="alert" className="field-error mt-3">
          {error}
        </p>
      )}
    </Modal>
  )
}