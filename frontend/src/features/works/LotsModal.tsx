import { useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Button, Field, Modal, Select, Stamp } from '../../components/ui'
import { worksService } from '../../services/works'
import type { WorkCategory } from '../../types/works'
import { EMPTY_LOT_FORM, lotFormSchema, PHASE_LABEL, PHASE_OPTIONS, toLotFormValues, toLotInput, type LotFormValues } from './schema'

function LotForm({ lot, onSaved, onCancel }: { lot: WorkCategory | null; onSaved: (message: string) => void; onCancel: () => void }) {
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string>()
  const {
    register,
    control,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<LotFormValues>({ resolver: zodResolver(lotFormSchema), defaultValues: lot ? toLotFormValues(lot) : EMPTY_LOT_FORM })

  async function submit(values: LotFormValues) {
    setSaving(true)
    setError(undefined)
    try {
      const input = toLotInput(values)
      if (lot) await worksService.updateCategory(lot.id, input)
      else await worksService.createCategory(input)
      onSaved(lot ? 'Lot modifié.' : `Lot « ${input.name} » ajouté.`)
      reset(EMPTY_LOT_FORM)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Le lot n’a pas pu être enregistré.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={handleSubmit(submit)} noValidate className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-[7rem_1fr]">
        <Field label="Code" error={errors.code?.message} {...register('code')} />
        <Field label="Nom du lot" error={errors.name?.message} {...register('name')} />
      </div>
      <Controller
        control={control}
        name="phase"
        render={({ field }) => <Select label="Phase" value={field.value} onValueChange={field.onChange} options={PHASE_OPTIONS} />}
      />
      {error && (
        <p role="alert" className="field-error">
          {error}
        </p>
      )}
      <div className="flex gap-3">
        <Button type="submit" loading={saving}>
          {lot ? 'Enregistrer le lot' : 'Ajouter le lot'}
        </Button>
        {lot && (
          <Button variant="quiet" onClick={onCancel}>
            Annuler
          </Button>
        )}
      </div>
    </form>
  )
}

interface LotsModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  categories: readonly WorkCategory[]
  onChanged: (message: string) => void
}

export function LotsModal({ open, onOpenChange, categories, onChanged }: LotsModalProps) {
  const [editing, setEditing] = useState<WorkCategory | null>(null)
  const [busyId, setBusyId] = useState<string>()

  async function toggle(c: WorkCategory) {
    setBusyId(c.id)
    try {
      await worksService.setCategoryActive(c.id, !c.active)
      onChanged(c.active ? `Lot « ${c.name} » désactivé.` : `Lot « ${c.name} » réactivé.`)
    } finally {
      setBusyId(undefined)
    }
  }

  return (
    <Modal
      open={open}
      onOpenChange={(o) => {
        if (!o) setEditing(null)
        onOpenChange(o)
      }}
      title="Gérer les lots"
      description="Les lots regroupent les ouvrages. Désactiver un lot le masque des nouveaux choix sans rien supprimer."
      footer={<Button onClick={() => onOpenChange(false)}>Fermer</Button>}
    >
      <ul className="divide-y divide-trait border border-trait">
        {categories.map((c) => (
          <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 p-3">
            <div>
              <p className="font-medium">
                <span className="num mr-2 text-xs text-doux">{c.code}</span>
                {c.name}
              </p>
              <p className="text-xs text-doux">{PHASE_LABEL[c.phase]}</p>
            </div>
            <div className="flex flex-wrap items-center gap-1">
              {!c.active && <Stamp>Inactif</Stamp>}
              <Button variant="quiet" onClick={() => setEditing(c)} aria-label={`Modifier le lot ${c.name}`}>
                Modifier
              </Button>
              <Button variant="quiet" loading={busyId === c.id} onClick={() => toggle(c)}>
                {c.active ? 'Désactiver' : 'Réactiver'}
              </Button>
            </div>
          </li>
        ))}
      </ul>

      <p className="mb-3 mt-6 font-semibold">{editing ? `Modifier le lot « ${editing.name} »` : 'Nouveau lot'}</p>
      <LotForm
        key={editing?.id ?? 'new'}
        lot={editing}
        onCancel={() => setEditing(null)}
        onSaved={(m) => {
          setEditing(null)
          onChanged(m)
        }}
      />
    </Modal>
  )
}