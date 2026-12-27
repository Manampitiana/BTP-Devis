import { errorMessage } from '../../lib/errors'
import { useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Button, Field, Modal, Select } from '../../components/ui'
import { useAsyncData } from '../../hooks/useAsyncData'
import { UNITS } from '../../lib/units'
import { materialsService } from '../../services/catalog'
import { suppliersService } from '../../services/suppliers'
import type { Material, PriceEntry } from '../../types/catalog'
import type { Supplier } from '../../types/supplier'
import { emptyPriceForm, PRICE_SOURCE_OPTIONS, priceFormSchema, toPriceInput, type PriceFormValues } from './schema'

const FORM_ID = 'price-form'

function PriceForm({ material, suppliers, onSubmit }: { material: Material; suppliers: readonly Supplier[]; onSubmit: (v: PriceFormValues) => void | Promise<void> }) {
  const {
    register,
    control,
    setValue,
    handleSubmit,
    formState: { errors },
  } = useForm<PriceFormValues>({ resolver: zodResolver(priceFormSchema), defaultValues: emptyPriceForm() })

  return (
    <form id={FORM_ID} onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          label={`Prix par ${UNITS[material.purchaseUnit].label.toLowerCase()}`}
          suffix="Ar"
          numeric
          error={errors.price?.message}
          {...register('price')}
        />
        <Field label="Date d’effet" type="date" error={errors.effectiveDate?.message} {...register('effectiveDate')} />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Controller
          control={control}
          name="supplierId"
          render={({ field }) => (
            <Select
              label="Fournisseur"
              value={field.value}
              hint="Facultatif. Gérez la liste dans Catalogue, Fournisseurs."
              options={[{ value: 'none', label: 'Sans fournisseur' }, ...suppliers.map((x) => ({ value: x.id, label: x.name }))]}
              onValueChange={(id) => {
                field.onChange(id)
                const chosen = suppliers.find((x) => x.id === id)
                if (chosen?.region) setValue('region', chosen.region)
              }}
            />
          )}
        />
        <Field label="Région ou ville" hint="Ex. Antananarivo" error={errors.region?.message} {...register('region')} />
      </div>

      <Controller
        control={control}
        name="source"
        render={({ field }) => (
          <Select label="Source du prix" value={field.value} onValueChange={field.onChange} options={PRICE_SOURCE_OPTIONS} />
        )}
      />
      <Field
        label="Précision sur la source"
        hint="Ex. numéro de devis ou de facture."
        error={errors.sourceNote?.message}
        {...register('sourceNote')}
      />
    </form>
  )
}

interface PriceFormModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  material: Material
  onSaved: (entry: PriceEntry) => void
}

export function PriceFormModal({ open, onOpenChange, material, onSaved }: PriceFormModalProps) {
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string>()
  const suppliers = useAsyncData(() => suppliersService.list(), [])

  async function handleSubmit(values: PriceFormValues) {
    setSaving(true)
    setError(undefined)
    try {
      const saved = await materialsService.addPrice(material.id, toPriceInput(values, suppliers.data ?? []))
      onSaved(saved)
      onOpenChange(false)
    } catch (e) {
      setError(errorMessage(e, 'Le prix n’a pas pu être enregistré. Vérifiez votre connexion et réessayez.'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title="Ajouter un prix"
      description="L’ancien prix est conservé dans l’historique. Les devis déjà émis gardent leurs prix figés."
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
      <PriceForm material={material} suppliers={suppliers.data ?? []} onSubmit={handleSubmit} />
      {error && (
        <p role="alert" className="field-error mt-3">
          {error}
        </p>
      )}
    </Modal>
  )
}