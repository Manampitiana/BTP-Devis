import { errorMessage } from '../../lib/errors'
import { useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Button, Field, Modal, Select } from '../../components/ui'
import { todayIso } from '../../lib/pricing'
import { expensesService } from '../../services/expenses'
import type { Expense } from '../../types/expense'
import { COST_CATEGORY_OPTIONS } from '../estimates/schema'
import {
  emptyExpenseForm,
  expenseSchema,
  NO_LOT_VALUE,
  STATE_OPTIONS,
  toExpenseFormValues,
  toExpenseInput,
  type ExpenseFormValues,
} from './schema'

const FORM_ID = 'expense-form'

function ExpenseForm({ expense, lots, onSubmit }: { expense?: Expense; lots: readonly string[]; onSubmit: (v: ExpenseFormValues) => void | Promise<void> }) {
  const {
    register,
    control,
    handleSubmit,
    formState: { errors },
  } = useForm<ExpenseFormValues>({
    resolver: zodResolver(expenseSchema),
    defaultValues: expense ? toExpenseFormValues(expense) : emptyExpenseForm(todayIso()),
  })

  const lotOptions = [{ value: NO_LOT_VALUE, label: 'Hors lot' }, ...lots.map((l) => ({ value: l, label: l }))]

  return (
    <form id={FORM_ID} onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
      <Field label="Libellé" error={errors.label?.message} {...register('label')} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Montant" suffix="Ar" numeric error={errors.amount?.message} {...register('amount')} />
        <Field label="Date" type="date" error={errors.date?.message} {...register('date')} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Controller
          control={control}
          name="category"
          render={({ field }) => <Select label="Catégorie de coût" value={field.value} onValueChange={field.onChange} options={COST_CATEGORY_OPTIONS} />}
        />
        <Controller
          control={control}
          name="lot"
          render={({ field }) => <Select label="Lot du devis" value={field.value} onValueChange={field.onChange} options={lotOptions} />}
        />
      </div>
      <Controller
        control={control}
        name="state"
        render={({ field }) => (
          <Select
            label="État"
            value={field.value}
            onValueChange={field.onChange}
            options={STATE_OPTIONS}
            hint="Une dépense engagée devient dépensée quand elle est payée."
          />
        )}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Fournisseur" hint="Facultatif" error={errors.supplier?.message} {...register('supplier')} />
        <Field label="Référence" hint="N° de facture ou de bon de commande" error={errors.reference?.message} {...register('reference')} />
      </div>
      <Field label="Note" hint="Facultatif" error={errors.note?.message} {...register('note')} />
    </form>
  )
}

interface ExpenseFormModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  projectId: string
  /** Noms des lots du devis de référence. */
  lots: readonly string[]
  expense?: Expense
  onSaved: (expense: Expense) => void
  onRequestDelete: (expense: Expense) => void
}

export function ExpenseFormModal({ open, onOpenChange, projectId, lots, expense, onSaved, onRequestDelete }: ExpenseFormModalProps) {
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string>()

  async function handleSubmit(values: ExpenseFormValues) {
    setSaving(true)
    setError(undefined)
    try {
      const input = toExpenseInput(values, projectId)
      const saved = expense ? await expensesService.update(expense.id, input) : await expensesService.create(input)
      onSaved(saved)
      onOpenChange(false)
    } catch (e) {
      setError(errorMessage(e, 'La dépense n’a pas pu être enregistrée. Vérifiez votre connexion et réessayez.'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title={expense ? 'Modifier la dépense' : 'Nouvelle dépense'}
      footer={
        <>
          {expense && (
            <Button variant="quiet" className="mr-auto text-brique" onClick={() => onRequestDelete(expense)}>
              Supprimer
            </Button>
          )}
          <Button variant="quiet" onClick={() => onOpenChange(false)}>
            Annuler
          </Button>
          <Button type="submit" form={FORM_ID} loading={saving}>
            Enregistrer
          </Button>
        </>
      }
    >
      <ExpenseForm expense={expense} lots={lots} onSubmit={handleSubmit} />
      {error && (
        <p role="alert" className="field-error mt-3">
          {error}
        </p>
      )}
    </Modal>
  )
}