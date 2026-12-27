import { useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Button, Field, Modal, Select } from '../../components/ui'
import { formatAr, parseAr } from '../../lib/money'
import { todayIso } from '../../lib/pricing'
import { invoicesService } from '../../services/invoices'
import type { Invoice } from '../../types/invoice'
import { opt, PAYMENT_METHOD_OPTIONS, paymentSchema, type PaymentValues } from './schema'

const FORM_ID = 'payment-form'

const STATUS_OPTIONS = [
  { value: 'confirme', label: 'Confirmé (argent reçu)' },
  { value: 'en_attente', label: 'En attente de confirmation' },
]

function PaymentForm({ remaining, onSubmit }: { remaining: number; onSubmit: (v: PaymentValues) => void | Promise<void> }) {
  const {
    register,
    control,
    handleSubmit,
    formState: { errors },
  } = useForm<PaymentValues>({
    resolver: zodResolver(paymentSchema),
    defaultValues: { amount: String(remaining), date: todayIso(), method: 'virement', reference: '', note: '', status: 'confirme' },
  })

  return (
    <form id={FORM_ID} onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          label="Montant reçu"
          suffix="Ar"
          numeric
          hint={`Reste à payer : ${formatAr(remaining)}`}
          error={errors.amount?.message}
          {...register('amount')}
        />
        <Field label="Date du paiement" type="date" error={errors.date?.message} {...register('date')} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Controller
          control={control}
          name="method"
          render={({ field }) => <Select label="Mode de paiement" value={field.value} onValueChange={field.onChange} options={PAYMENT_METHOD_OPTIONS} />}
        />
        <Controller
          control={control}
          name="status"
          render={({ field }) => <Select label="Statut" value={field.value} onValueChange={field.onChange} options={STATUS_OPTIONS} />}
        />
      </div>
      <Field
        label="Référence"
        hint="Numéro de virement, de chèque ou de transaction mobile."
        error={errors.reference?.message}
        {...register('reference')}
      />
      <Field label="Note" hint="Facultatif." error={errors.note?.message} {...register('note')} />
    </form>
  )
}

interface PaymentModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  invoice: Invoice
  /** Reste à payer, paiements en attente compris : on ne peut pas dépasser. */
  remaining: number
  onSaved: () => void
}

export function PaymentModal({ open, onOpenChange, invoice, remaining, onSaved }: PaymentModalProps) {
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string>()

  async function handleSubmit(values: PaymentValues) {
    setSaving(true)
    setError(undefined)
    try {
      const amount = parseAr(values.amount)
      await invoicesService.addPayment(invoice.id, {
        amount: amount.ok ? amount.value : 0,
        date: values.date,
        method: values.method,
        reference: opt(values.reference),
        note: opt(values.note),
        status: values.status,
      })
      onSaved()
      onOpenChange(false)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Le paiement n’a pas pu être enregistré.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title="Enregistrer un paiement"
      description={`Facture ${invoice.number}. Le paiement ne peut pas dépasser le reste à payer.`}
      footer={
        <>
          <Button variant="quiet" onClick={() => onOpenChange(false)}>
            Annuler
          </Button>
          <Button type="submit" form={FORM_ID} loading={saving}>
            Enregistrer le paiement
          </Button>
        </>
      }
    >
      <PaymentForm remaining={remaining} onSubmit={handleSubmit} />
      {error && (
        <p role="alert" className="field-error mt-3">
          {error}
        </p>
      )}
    </Modal>
  )
}