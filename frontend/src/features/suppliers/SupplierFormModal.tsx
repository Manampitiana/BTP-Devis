import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Button, Field, Modal, Textarea } from '../../components/ui'
import { suppliersService } from '../../services/suppliers'
import type { Supplier } from '../../types/supplier'

const schema = z.object({
  name: z.string().trim().min(2, 'Saisissez le nom du fournisseur'),
  contactName: z.string().trim().optional(),
  phone: z.string().trim().optional(),
  email: z.string().trim().email('Adresse e-mail invalide').or(z.literal('')).optional(),
  address: z.string().trim().optional(),
  region: z.string().trim().optional(),
  deliveryTerms: z.string().trim().optional(),
  products: z.string().trim().optional(),
})
type Values = z.infer<typeof schema>

const opt = (s?: string) => (s && s.trim() !== '' ? s.trim() : undefined)
const FORM_ID = 'supplier-form'

function SupplierForm({ supplier, onSubmit }: { supplier?: Supplier; onSubmit: (v: Values) => void | Promise<void> }) {
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: supplier?.name ?? '',
      contactName: supplier?.contactName ?? '',
      phone: supplier?.phone ?? '',
      email: supplier?.email ?? '',
      address: supplier?.address ?? '',
      region: supplier?.region ?? '',
      deliveryTerms: supplier?.deliveryTerms ?? '',
      products: supplier?.products ?? '',
    },
  })

  return (
    <form id={FORM_ID} onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
      <Field label="Nom du fournisseur" error={errors.name?.message} {...register('name')} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Personne à contacter" error={errors.contactName?.message} {...register('contactName')} />
        <Field label="Région ou ville" hint="Sert de zone pour comparer les prix." error={errors.region?.message} {...register('region')} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Téléphone" type="tel" error={errors.phone?.message} {...register('phone')} />
        <Field label="Adresse e-mail" type="email" error={errors.email?.message} {...register('email')} />
      </div>
      <Field label="Adresse" error={errors.address?.message} {...register('address')} />
      <Textarea
        label="Conditions de livraison"
        hint="Délai, minimum de commande, transport."
        error={errors.deliveryTerms?.message}
        {...register('deliveryTerms')}
      />
      <Textarea label="Produits et services fournis" error={errors.products?.message} {...register('products')} />
    </form>
  )
}

interface SupplierFormModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Absent : création. Présent : modification. */
  supplier?: Supplier
  onSaved: (supplier: Supplier) => void
}

export function SupplierFormModal({ open, onOpenChange, supplier, onSaved }: SupplierFormModalProps) {
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string>()

  async function handleSubmit(v: Values) {
    setSaving(true)
    setError(undefined)
    try {
      const input = {
        name: v.name.trim(),
        contactName: opt(v.contactName),
        phone: opt(v.phone),
        email: opt(v.email),
        address: opt(v.address),
        region: opt(v.region),
        deliveryTerms: opt(v.deliveryTerms),
        products: opt(v.products),
      }
      const saved = supplier ? await suppliersService.update(supplier.id, input) : await suppliersService.create(input)
      onSaved(saved)
      onOpenChange(false)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Le fournisseur n’a pas pu être enregistré. Réessayez.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title={supplier ? 'Modifier le fournisseur' : 'Nouveau fournisseur'}
      description={supplier ? undefined : 'Les prix s’ajoutent ensuite depuis la fiche d’un matériau, en choisissant ce fournisseur.'}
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
      <SupplierForm supplier={supplier} onSubmit={handleSubmit} />
      {error && (
        <p role="alert" className="field-error mt-3">
          {error}
        </p>
      )}
    </Modal>
  )
}