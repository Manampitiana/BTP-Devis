import { errorMessage } from '../lib/errors'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { PageHeader } from '../components/layout'
import { ORGANIZATION_CHANGED } from '../components/layout/Brand'
import { Button, Field, Notice, Panel, Stamp, Textarea } from '../components/ui'
import { useAsyncData } from '../hooks/useAsyncData'
import { useNotice } from '../hooks/useNotice'
import { SettingsTabs } from '../features/settings/SettingsTabs'
import { organizationService } from '../services/organization'
import type { Organization } from '../types/organization'

const schema = z.object({
  name: z.string().trim().min(2, 'Saisissez le nom de l’entreprise'),
  address: z.string().trim().min(3, 'Saisissez l’adresse'),
  phone: z.string().trim().optional(),
  email: z.string().trim().email('Adresse e-mail invalide').or(z.literal('')).optional(),
  nif: z.string().trim().optional(),
  stat: z.string().trim().optional(),
  footerNote: z.string().trim().optional(),
  paymentInstructions: z.string().trim().max(1000, '1000 caractères au plus').optional(),
})
type Values = z.infer<typeof schema>

const opt = (s?: string) => (s && s.trim() !== '' ? s.trim() : undefined)

function CompanyForm({ org, onSaved }: { org: Organization; onSaved: () => void }) {
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string>()
  const [logo, setLogo] = useState(org.logo)
  const [logoError, setLogoError] = useState<string>()

  function pickLogo(file: File | undefined) {
    if (!file) return
    if (!['image/png', 'image/jpeg'].includes(file.type) || file.size > 200 * 1024) {
      setLogoError('Choisissez une image PNG ou JPEG de 200 Ko au plus.')
      return
    }
    const reader = new FileReader()
    reader.onload = () => {
      setLogoError(undefined)
      setLogo(String(reader.result))
    }
    reader.onerror = () => setLogoError('Le fichier n’a pas pu être lu.')
    reader.readAsDataURL(file)
  }
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: org.name,
      address: org.address,
      phone: org.phone ?? '',
      email: org.email ?? '',
      nif: org.nif ?? '',
      stat: org.stat ?? '',
      footerNote: org.footerNote ?? '',
      paymentInstructions: org.paymentInstructions ?? '',
    },
  })

  async function submit(v: Values) {
    setSaving(true)
    setError(undefined)
    try {
      await organizationService.update({
        name: v.name.trim(),
        address: v.address.trim(),
        phone: opt(v.phone),
        email: opt(v.email),
        nif: opt(v.nif),
        stat: opt(v.stat),
        footerNote: opt(v.footerNote),
        paymentInstructions: opt(v.paymentInstructions),
        logo: logo ?? (org.logo ? null : undefined),
      })
      onSaved()
    } catch (e) {
      setError(errorMessage(e, 'Les paramètres n’ont pas pu être enregistrés. Réessayez.'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={handleSubmit(submit)} noValidate className="space-y-4">
      <div className="space-y-2">
        <label htmlFor="logo" className="block text-sm font-medium">
          Logo (PNG ou JPEG, 200 Ko au plus)
        </label>
        {logo && <img src={logo} alt="Logo actuel" className="max-h-20 max-w-[14rem] object-contain" />}
        <input
          id="logo"
          type="file"
          accept="image/png,image/jpeg"
          className="block text-sm"
          onChange={(e) => {
            pickLogo(e.target.files?.[0])
            e.target.value = ''
          }}
        />
        {logo && (
          <Button type="button" variant="secondary" onClick={() => setLogo(undefined)}>
            Retirer le logo
          </Button>
        )}
        {logoError && (
          <p role="alert" className="field-error">
            {logoError}
          </p>
        )}
      </div>
      <Field label="Nom de l’entreprise" error={errors.name?.message} {...register('name')} />
      <Field label="Adresse" error={errors.address?.message} {...register('address')} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Téléphone" type="tel" error={errors.phone?.message} {...register('phone')} />
        <Field label="Adresse e-mail" type="email" error={errors.email?.message} {...register('email')} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="NIF" hint="Facultatif" error={errors.nif?.message} {...register('nif')} />
        <Field label="STAT" hint="Facultatif" error={errors.stat?.message} {...register('stat')} />
      </div>
      <Textarea
        label="Modalités de règlement"
        hint="Imprimé sur les factures. Exemple : MVola 034 00 000 00 (nom du titulaire), virement sur le compte…, chèque à l’ordre de…"
        error={errors.paymentInstructions?.message}
        {...register('paymentInstructions')}
      />
      <Textarea
        label="Mention de pied de page"
        hint="Texte affiché en bas des devis (facultatif)."
        error={errors.footerNote?.message}
        {...register('footerNote')}
      />
      {error && (
        <p role="alert" className="field-error">
          {error}
        </p>
      )}
      <Button type="submit" loading={saving}>
        Enregistrer
      </Button>
    </form>
  )
}

export default function SettingsPage() {
  const { data, error, reload } = useAsyncData(() => organizationService.get(), [])
  const { message, show } = useNotice()

  return (
    <>
      <PageHeader title="Paramètres" description="Informations de l’entreprise reprises sur les devis." />
      <SettingsTabs />
      {message && <Notice>{message}</Notice>}

      <Panel cote className="max-w-2xl p-5">
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <h2 className="text-xl">Entreprise</h2>
          {data?.isDemo && <Stamp>Profil de démonstration</Stamp>}
        </div>
        <p className="mb-4 text-sm text-doux">
          Ces informations figurent en en-tête et en pied des documents. Les mentions légales et fiscales à y faire figurer doivent être vérifiées au regard des règles applicables à Madagascar. Les taux (taxe, frais, remise) se règlent dans chaque devis.
        </p>
        {error ? (
          <div>
            <p className="text-sm font-medium text-brique">Les paramètres n’ont pas pu être chargés : {error}</p>
            <Button variant="secondary" className="mt-3" onClick={reload}>
              Réessayer
            </Button>
          </div>
        ) : !data ? (
          <p className="text-sm text-doux">Chargement…</p>
        ) : (
          <CompanyForm
            org={data}
            onSaved={() => {
              show('Paramètres enregistrés.')
              window.dispatchEvent(new Event(ORGANIZATION_CHANGED))
              reload()
            }}
          />
        )}
      </Panel>
    </>
  )
}