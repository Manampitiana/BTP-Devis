import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Button, Field, Modal, Textarea } from '../../components/ui'
import { parseAr } from '../../lib/money'
import { invoicesService } from '../../services/invoices'
import type { Invoice } from '../../types/invoice'
import { invoiceEditSchema, opt, type InvoiceEditValues } from './schema'

const FORM_ID = 'invoice-edit-form'

function EditForm({ invoice, onSubmit }: { invoice: Invoice; onSubmit: (v: InvoiceEditValues) => void | Promise<void> }) {
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<InvoiceEditValues>({
    resolver: zodResolver(invoiceEditSchema),
    defaultValues: {
      label: invoice.label,
      amount: String(invoice.amount),
      issueDate: invoice.issueDate ?? '',
      dueDate: invoice.dueDate ?? '',
      notes: invoice.notes ?? '',
    },
  })

  return (
    <form id={FORM_ID} onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
      <Field label="Libellé" error={errors.label?.message} {...register('label')} />
      <Field
        label="Montant"
        suffix="Ar"
        numeric
        hint={invoice.kind === 'solde' ? 'Un solde couvre tout ce qu’il reste à facturer sur le devis.' : undefined}
        error={errors.amount?.message}
        {...register('amount')}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Date d’émission" type="date" hint="Aujourd’hui si vide." error={errors.issueDate?.message} {...register('issueDate')} />
        <Field label="Échéance" type="date" hint="Obligatoire pour émettre." error={errors.dueDate?.message} {...register('dueDate')} />
      </div>
      <Textarea label="Notes" hint="Facultatif." error={errors.notes?.message} {...register('notes')} />
    </form>
  )
}

interface InvoiceEditModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  invoice: Invoice
  onSaved: () => void
}

export function InvoiceEditModal({ open, onOpenChange, invoice, onSaved }: InvoiceEditModalProps) {
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string>()

  async function handleSubmit(values: InvoiceEditValues) {
    setSaving(true)
    setError(undefined)
    try {
      const amount = parseAr(values.amount)
      await invoicesService.update(invoice.id, {
        label: values.label,
        amount: amount.ok ? amount.value : 0,
        issueDate: opt(values.issueDate),
        dueDate: opt(values.dueDate),
        notes: opt(values.notes),
      })
      onSaved()
      onOpenChange(false)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'La facture n’a pas pu être enregistrée.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title="Modifier la facture"
      description="Seul un brouillon est modifiable. Une fois émise, la facture est figée."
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
      <EditForm invoice={invoice} onSubmit={handleSubmit} />
      {error && (
        <p role="alert" className="field-error mt-3">
          {error}
        </p>
      )}
    </Modal>
  )
}