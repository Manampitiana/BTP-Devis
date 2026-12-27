import { useState } from 'react'
import { Controller, useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Button, Field, Modal, Select } from '../../components/ui'
import { useAsyncData } from '../../hooks/useAsyncData'
import { acceptedTotal, remainingToInvoice } from '../../lib/invoices'
import { formatAr } from '../../lib/money'
import { estimatesService } from '../../services/estimates'
import { invoicesService } from '../../services/invoices'
import type { Estimate } from '../../types/estimate'
import type { Invoice } from '../../types/invoice'
import { computeInvoiceAmount, createInvoiceSchema, KIND_OPTIONS, opt, type CreateInvoiceValues } from './schema'

const FORM_ID = 'create-invoice-form'

const MODE_OPTIONS = [
  { value: 'pourcentage', label: 'Pourcentage du devis' },
  { value: 'montant', label: 'Montant en Ariary' },
]

interface FormProps {
  estimates: readonly Estimate[]
  invoices: readonly Invoice[]
  defaultEstimateId?: string
  onSubmit: (values: CreateInvoiceValues, amount: number) => void | Promise<void>
}

function CreateForm({ estimates, invoices, defaultEstimateId, onSubmit }: FormProps) {
  const {
    register,
    control,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<CreateInvoiceValues>({
    resolver: zodResolver(createInvoiceSchema),
    defaultValues: { estimateId: defaultEstimateId ?? '', kind: 'acompte', mode: 'pourcentage', value: '', label: '', notes: '' },
  })

  const watched = useWatch({ control })
  const estimate = estimates.find((e) => e.id === watched.estimateId)
  const total = estimate ? acceptedTotal(estimate) : undefined
  const remaining = estimate && total !== undefined ? remainingToInvoice(total, invoices, estimate.id) : undefined
  const amount = total !== undefined && remaining !== undefined ? computeInvoiceAmount(watched, total, remaining) : undefined

  const estimateOptions = estimates.map((e) => ({ value: e.id, label: `${e.number}, ${e.title}` }))

  function submit(values: CreateInvoiceValues) {
    if (total === undefined || remaining === undefined) return
    const computed = computeInvoiceAmount(values, total, remaining)
    if (computed === undefined) return
    if (computed <= 0 || computed > remaining) {
      setError('value', { message: 'Ce montant dépasse ce qu’il reste à facturer.' })
      return
    }
    return onSubmit(values, computed)
  }

  return (
    <form id={FORM_ID} onSubmit={handleSubmit(submit)} noValidate className="space-y-4">
      <Controller
        control={control}
        name="estimateId"
        render={({ field }) => (
          <Select
            label="Devis accepté"
            value={field.value}
            onValueChange={field.onChange}
            options={estimateOptions}
            placeholder="Choisir un devis"
            error={errors.estimateId?.message}
            hint={estimateOptions.length === 0 ? 'Aucun devis accepté. Marquez un devis comme accepté pour pouvoir le facturer.' : undefined}
          />
        )}
      />

      <Controller
        control={control}
        name="kind"
        render={({ field }) => <Select label="Type de facture" value={field.value} onValueChange={field.onChange} options={KIND_OPTIONS} />}
      />

      {watched.kind !== 'solde' && (
        <div className="grid gap-4 sm:grid-cols-2">
          <Controller
            control={control}
            name="mode"
            render={({ field }) => <Select label="Calcul" value={field.value} onValueChange={field.onChange} options={MODE_OPTIONS} />}
          />
          <Field
            label={watched.mode === 'montant' ? 'Montant' : 'Pourcentage'}
            suffix={watched.mode === 'montant' ? 'Ar' : '%'}
            numeric
            hint="Aucun pourcentage n’est imposé : fixez-le selon les conditions du devis."
            error={errors.value?.message}
            {...register('value')}
          />
        </div>
      )}

      {estimate && total !== undefined && remaining !== undefined && (
        <dl className="divide-y divide-trait border border-trait bg-beton px-4 py-2 text-sm">
          <div className="flex justify-between gap-4 py-1.5">
            <dt className="text-doux">Total du devis accepté</dt>
            <dd className="num">{formatAr(total)}</dd>
          </div>
          <div className="flex justify-between gap-4 py-1.5">
            <dt className="text-doux">Déjà facturé</dt>
            <dd className="num">{formatAr(total - remaining)}</dd>
          </div>
          <div className="flex justify-between gap-4 py-1.5">
            <dt className="text-doux">Reste à facturer</dt>
            <dd className="num">{formatAr(remaining)}</dd>
          </div>
          <div className="flex justify-between gap-4 py-1.5 font-semibold">
            <dt>Montant de cette facture</dt>
            <dd className="num">{amount !== undefined ? formatAr(amount) : '—'}</dd>
          </div>
        </dl>
      )}

      <Field label="Libellé" hint="Facultatif : généré automatiquement si vide." error={errors.label?.message} {...register('label')} />
    </form>
  )
}

interface CreateInvoiceModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  defaultEstimateId?: string
  onCreated: (invoice: Invoice) => void
}

export function CreateInvoiceModal({ open, onOpenChange, defaultEstimateId, onCreated }: CreateInvoiceModalProps) {
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string>()
  const estimates = useAsyncData(() => estimatesService.list(), [])
  const invoices = useAsyncData(() => invoicesService.list(), [])

  const accepted = (estimates.data ?? []).filter((e) => acceptedTotal(e) !== undefined)
  const ready = Boolean(estimates.data && invoices.data)

  async function handleSubmit(values: CreateInvoiceValues, amount: number) {
    setSaving(true)
    setError(undefined)
    try {
      const created = await invoicesService.create({
        estimateId: values.estimateId,
        kind: values.kind,
        amount,
        label: opt(values.label),
        notes: opt(values.notes),
      })
      onCreated(created)
      onOpenChange(false)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'La facture n’a pas pu être créée. Réessayez.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title="Nouvelle facture"
      description="La facture est créée en brouillon. Elle ne peut jamais dépasser le total du devis accepté."
      footer={
        <>
          <Button variant="quiet" onClick={() => onOpenChange(false)}>
            Annuler
          </Button>
          <Button type="submit" form={FORM_ID} loading={saving} disabled={!ready}>
            Créer la facture
          </Button>
        </>
      }
    >
      {ready ? (
        <CreateForm estimates={accepted} invoices={(invoices.data ?? []).map((r) => r.invoice)} defaultEstimateId={defaultEstimateId} onSubmit={handleSubmit} />
      ) : (
        <p className="text-sm text-doux">Chargement des devis…</p>
      )}
      {error && (
        <p role="alert" className="field-error mt-3">
          {error}
        </p>
      )}
    </Modal>
  )
}