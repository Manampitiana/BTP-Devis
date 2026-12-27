import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Button, Field, Modal } from '../../components/ui'
import type { EstimateSection } from '../../types/estimate'

const schema = z.object({ name: z.string().trim().min(2, 'Saisissez le nom du lot') })
type Values = z.infer<typeof schema>

const FORM_ID = 'section-form'

function SectionForm({ section, onSubmit }: { section?: EstimateSection; onSubmit: (name: string) => void }) {
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<Values>({ resolver: zodResolver(schema), defaultValues: { name: section?.name ?? '' } })
  return (
    <form id={FORM_ID} onSubmit={handleSubmit((v) => onSubmit(v.name))} noValidate>
      <Field label="Nom du lot" hint="Par exemple : Fondations, Gros œuvre, Revêtements." error={errors.name?.message} {...register('name')} />
    </form>
  )
}

interface SectionModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  section?: EstimateSection
  onSubmit: (name: string) => void
}

export function SectionModal({ open, onOpenChange, section, onSubmit }: SectionModalProps) {
  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title={section ? 'Renommer le lot' : 'Nouveau lot'}
      footer={
        <>
          <Button variant="quiet" onClick={() => onOpenChange(false)}>
            Annuler
          </Button>
          <Button type="submit" form={FORM_ID}>
            Valider
          </Button>
        </>
      }
    >
      <SectionForm
        section={section}
        onSubmit={(name) => {
          onSubmit(name)
          onOpenChange(false)
        }}
      />
    </Modal>
  )
}