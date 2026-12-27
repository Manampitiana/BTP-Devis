import { Controller, useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Alert, Button, Field, Modal, Select } from '../../components/ui'
import { lineAmount, formatAr, parseAr } from '../../lib/money'
import { parseQty, UNITS } from '../../lib/units'
import type { EstimateLine } from '../../types/estimate'
import type { LaborRate } from '../../types/labor'
import { WORK_UNIT_OPTIONS } from '../works/schema'
import { COST_CATEGORY_OPTIONS, emptyLineForm, lineFormSchema, toLine, toLineFormValues, type LineFormValues } from './schema'

const FORM_ID = 'estimate-line-form'

function LineForm({ line, rates, onSubmit }: { line?: EstimateLine; rates: readonly LaborRate[]; onSubmit: (v: LineFormValues) => void }) {
  const {
    register,
    control,
    handleSubmit,
    setValue,
    formState: { errors },
  } = useForm<LineFormValues>({ resolver: zodResolver(lineFormSchema), defaultValues: line ? toLineFormValues(line) : emptyLineForm() })

  const watched = useWatch({ control })
  const q = parseQty(watched.quantity ?? '')
  const p = parseAr(watched.unitPrice ?? '')
  const rateOptions = [{ value: 'none', label: 'Aucun, saisie libre' }, ...rates.map((r) => ({ value: r.id, label: `${r.name} (${UNITS[r.unit].symbol})` }))]

  return (
    <form id={FORM_ID} onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
      {line?.flag && (
        <div>
          <Alert>À vérifier : {line.flag}.</Alert>
          <label className="flex min-h-touch items-start gap-2 text-sm">
            <input type="checkbox" className="mt-1 h-4 w-4 accent-chantier" {...register('verified')} />
            <span>J’ai vérifié cette ligne (quantité, prix et recette).</span>
          </label>
        </div>
      )}

      {!line && rates.length > 0 && (
        <Controller
          control={control}
          name="laborRateId"
          render={({ field }) => (
            <Select
              label="Depuis un tarif de main-d’œuvre"
              value={field.value ?? 'none'}
              hint="Facultatif : préremplit la désignation, l’unité et le prix."
              options={rateOptions}
              onValueChange={(id) => {
                field.onChange(id)
                const r = rates.find((x) => x.id === id)
                if (!r) return
                setValue('designation', r.name)
                setValue('unit', r.unit as LineFormValues['unit'])
                setValue('unitPrice', String(r.price))
                setValue('category', 'main_oeuvre')
              }}
            />
          )}
        />
      )}

      <div className="grid gap-4 sm:grid-cols-[8rem_1fr]">
        <Field label="Code" hint="Facultatif" error={errors.code?.message} {...register('code')} />
        <Field label="Désignation" error={errors.designation?.message} {...register('designation')} />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Quantité" numeric error={errors.quantity?.message} {...register('quantity')} />
        <Controller
          control={control}
          name="unit"
          render={({ field }) => <Select label="Unité" value={field.value} onValueChange={field.onChange} options={WORK_UNIT_OPTIONS} />}
        />
        <Field label="Prix unitaire" suffix="Ar" numeric error={errors.unitPrice?.message} {...register('unitPrice')} />
        <Controller
          control={control}
          name="category"
          render={({ field }) => <Select label="Catégorie de coût" value={field.value} onValueChange={field.onChange} options={COST_CATEGORY_OPTIONS} />}
        />
      </div>

      <p className="text-sm">
        <span className="text-doux">Montant de la ligne : </span>
        <span className="num font-semibold">{q.ok && p.ok ? formatAr(lineAmount(q.value, p.value)) : '—'}</span>
      </p>
    </form>
  )
}

interface LineModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Absent : nouvelle ligne. Présent : modification. */
  line?: EstimateLine
  rates: readonly LaborRate[]
  onSubmit: (line: EstimateLine) => void
  onRequestDelete: (line: EstimateLine) => void
}

export function LineModal({ open, onOpenChange, line, rates, onSubmit, onRequestDelete }: LineModalProps) {
  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title={line ? 'Modifier la ligne' : 'Nouvelle ligne'}
      description="Le prix saisi est figé dans le devis : une modification du catalogue ne le changera pas."
      footer={
        <>
          {line && (
            <Button variant="quiet" className="mr-auto text-brique" onClick={() => onRequestDelete(line)}>
              Supprimer
            </Button>
          )}
          <Button variant="quiet" onClick={() => onOpenChange(false)}>
            Annuler
          </Button>
          <Button type="submit" form={FORM_ID}>
            Valider la ligne
          </Button>
        </>
      }
    >
      <LineForm
        line={line}
        rates={rates}
        onSubmit={(values) => {
          onSubmit(toLine(values, line))
          onOpenChange(false)
        }}
      />
    </Modal>
  )
}