import { amountInWords } from '../../lib/amountInWords'
import { formatDate } from '../../lib/dates'
import { sectionTotal, versionTotals } from '../../lib/estimates'
import { formatAr, lineAmount } from '../../lib/money'
import { getStatus } from '../../lib/status'
import { UNITS } from '../../lib/units'
import type { Client } from '../../types/client'
import type { Estimate, EstimateStatus, EstimateVersion } from '../../types/estimate'
import type { Organization } from '../../types/organization'
import type { Project } from '../../types/project'

interface EstimateDocumentProps {
  estimate: Estimate
  version: EstimateVersion
  project?: Project | null
  client?: Client | null
  organization: Organization
}

/** Mention visible sur le document quand il n'a pas de valeur contractuelle. */
const NOTICE: Partial<Record<EstimateStatus, string>> = {
  brouillon: 'Brouillon : document non contractuel, ne pas transmettre au client.',
  en_validation: 'En cours de validation : document non contractuel.',
  annule: 'Devis annulé.',
  refuse: 'Devis refusé par le client.',
  expire: 'Devis expiré.',
}

const qtyFormat = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 3 })
const pct = (n: number) => `${String(n).replace('.', ',')} %`

/**
 * Document de devis (cahier des charges, 8.1) : en-tête, références, client et projet, détail par lot,
 * récapitulatif, conditions, signatures et pied de page. Présentation seule : tout vient de la version affichée.
 */
export function EstimateDocument({ estimate, version, project, client, organization: org }: EstimateDocumentProps) {
  const totals = versionTotals(version)
  const p = version.params
  const notice = NOTICE[version.status]

  return (
    <article
      className="print-doc mx-auto w-full max-w-[210mm] border border-trait bg-blanc p-6 text-sm text-encre md:p-12"
      aria-label={`Devis ${estimate.number}, version ${version.number}`}
    >
      {notice && (
        <p className="print-keep mb-6 border border-ocre bg-ocre-pale px-3 py-2 text-sm font-semibold text-ocre">{notice}</p>
      )}

      <header className="print-keep grid gap-6 border-b-2 border-encre pb-6 sm:grid-cols-2">
        <div>
          {org.logo && <img src={org.logo} alt="" className="mb-3 max-h-20 max-w-[14rem] object-contain" />}
          <p className="font-display text-xl font-extrabold" style={{ fontStretch: '88%' }}>
            {org.name}
          </p>
          <p className="mt-2 whitespace-pre-line">{org.address}</p>
          {org.phone && <p className="num">{org.phone}</p>}
          {org.email && <p>{org.email}</p>}
          {(org.nif || org.stat) && (
            <p className="mt-2 text-xs text-doux">
              {org.nif && <span className="num mr-3">NIF {org.nif}</span>}
              {org.stat && <span className="num">STAT {org.stat}</span>}
            </p>
          )}
        </div>
        <div className="sm:text-right">
          <p className="font-display text-3xl font-extrabold" style={{ fontStretch: '85%' }}>
            Devis
          </p>
          <p className="num text-base font-semibold">{estimate.number}</p>
          <dl className="mt-2 space-y-0.5">
            <div>
              <dt className="inline text-doux">Version </dt>
              <dd className="num inline">{version.number}</dd>
            </div>
            <div>
              <dt className="inline text-doux">Émis le </dt>
              <dd className="inline">{version.issuedAt ? formatDate(version.issuedAt) : 'non émis'}</dd>
            </div>
            <div>
              <dt className="inline text-doux">Valable jusqu’au </dt>
              <dd className="inline">{version.validUntil ? formatDate(version.validUntil) : 'à préciser'}</dd>
            </div>
            <div>
              <dt className="inline text-doux">Statut </dt>
              <dd className="inline">{getStatus('devis', version.status).label}</dd>
            </div>
          </dl>
        </div>
      </header>

      <section className="print-keep mt-6 grid gap-6 sm:grid-cols-2" aria-label="Client et projet">
        <div>
          <h2 className="mb-1 text-base">Client</h2>
          {client ? (
            <>
              <p className="font-semibold">{client.name}</p>
              {client.contactName && <p>{client.contactName}</p>}
              <p>{client.billingAddress}</p>
              {client.phone && <p className="num">{client.phone}</p>}
              {client.email && <p>{client.email}</p>}
            </>
          ) : (
            <p className="text-doux">Client non renseigné</p>
          )}
        </div>
        <div>
          <h2 className="mb-1 text-base">Projet</h2>
          {project ? (
            <>
              <p className="font-semibold">{project.name}</p>
              <p className="num text-xs text-doux">{project.reference}</p>
              <p>{project.siteAddress}</p>
            </>
          ) : (
            <p className="text-doux">Projet non renseigné</p>
          )}
        </div>
      </section>

      <p className="mt-6 text-base">
        <span className="text-doux">Objet : </span>
        <span className="font-semibold">{estimate.title}</span>
      </p>

      <section className="mt-4" aria-label="Détail du devis">
        {version.sections.length === 0 ? (
          <p className="border border-dashed border-trait p-4 text-doux">Ce devis ne contient aucune ligne.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="table-base min-w-[34rem]">
              <thead>
                <tr>
                  <th scope="col">Désignation</th>
                  <th scope="col">Unité</th>
                  <th scope="col" className="text-right">Quantité</th>
                  <th scope="col" className="text-right">Prix unitaire</th>
                  <th scope="col" className="text-right">Montant</th>
                </tr>
              </thead>
              {version.sections.map((section) => (
                <tbody key={section.id}>
                  <tr>
                    <th scope="colgroup" colSpan={5} className="border-b border-encre pt-4 text-left text-sm font-semibold text-encre">
                      {section.name}
                    </th>
                  </tr>
                  {section.lines.map((l) => (
                    <tr key={l.id}>
                      <td>
                        {l.code && <span className="num mr-2 text-xs text-doux">{l.code}</span>}
                        {l.designation}
                      </td>
                      <td className="num whitespace-nowrap">{UNITS[l.unit].symbol}</td>
                      <td className="num whitespace-nowrap text-right">{qtyFormat.format(l.quantity)}</td>
                      <td className="num whitespace-nowrap text-right">{formatAr(l.unitPrice, { withCurrency: false })}</td>
                      <td className="num whitespace-nowrap text-right">{formatAr(lineAmount(l.quantity, l.unitPrice), { withCurrency: false })}</td>
                    </tr>
                  ))}
                  <tr>
                    <td colSpan={4} className="text-right font-semibold">
                      Total {section.name}
                    </td>
                    <td className="num whitespace-nowrap text-right font-semibold">{formatAr(sectionTotal(section), { withCurrency: false })}</td>
                  </tr>
                </tbody>
              ))}
            </table>
          </div>
        )}
      </section>

      <section className="print-keep mt-6 flex justify-end" aria-label="Récapitulatif">
        <dl className="w-full max-w-sm divide-y divide-trait">
          <div className="flex justify-between gap-4 py-1.5">
            <dt className="text-doux">Total des lots</dt>
            <dd className="num">{formatAr(totals.directCost)}</dd>
          </div>
          {totals.overhead !== 0 && (
            <div className="flex justify-between gap-4 py-1.5">
              <dt className="text-doux">Frais ({pct(p.overheadPct)})</dt>
              <dd className="num">{formatAr(totals.overhead)}</dd>
            </div>
          )}
          {totals.discount !== 0 && (
            <div className="flex justify-between gap-4 py-1.5">
              <dt className="text-doux">Remise ({pct(p.discountPct)})</dt>
              <dd className="num">{formatAr(-totals.discount)}</dd>
            </div>
          )}
          {(totals.overhead !== 0 || totals.discount !== 0) && (
            <div className="flex justify-between gap-4 py-1.5">
              <dt className="text-doux">Sous-total</dt>
              <dd className="num">{formatAr(totals.subtotalAfterDiscount)}</dd>
            </div>
          )}
          {totals.tax !== 0 && (
            <div className="flex justify-between gap-4 py-1.5">
              <dt className="text-doux">Taxe ({pct(p.taxPct)})</dt>
              <dd className="num">{formatAr(totals.tax)}</dd>
            </div>
          )}
          <div className="flex items-baseline justify-between gap-4 border-t-2 border-encre pt-3">
            <dt className="font-semibold">Total à payer</dt>
            <dd className="num text-xl font-semibold text-chantier">{formatAr(totals.total)}</dd>
          </div>
        </dl>
      </section>
      <p className="mt-1 text-right text-xs text-doux">Montants en Ariary (Ar).</p>
      <p className="print-keep mt-4">
        Arrêté le présent devis à la somme de <span className="font-semibold">{amountInWords(totals.total)}</span>.
      </p>

      <section className="print-keep mt-8" aria-label="Conditions">
        <h2 className="mb-2 text-base">Conditions</h2>
        <dl className="space-y-3">
          <div>
            <dt className="text-doux">Validité de l’offre</dt>
            <dd>{version.validUntil ? `Jusqu’au ${formatDate(version.validUntil)}.` : 'À préciser.'}</dd>
          </div>
          <div>
            <dt className="text-doux">Modalités de paiement</dt>
            <dd className="whitespace-pre-line">{version.paymentTerms ?? 'À préciser.'}</dd>
          </div>
          <div>
            <dt className="text-doux">Exclusions et réserves</dt>
            <dd className="whitespace-pre-line">{version.exclusions ?? 'Aucune exclusion mentionnée.'}</dd>
          </div>
        </dl>
      </section>

      <section className="print-keep mt-8 grid grid-cols-2 gap-6" aria-label="Acceptation">
        <div className="h-32 border border-trait p-3 text-xs text-doux">Pour l’entreprise, nom et signature</div>
        <div className="h-32 border border-trait p-3 text-xs text-doux">Bon pour accord du client, date et signature</div>
      </section>

      <footer className="print-keep mt-8 border-t border-trait pt-3 text-center text-xs text-doux">
        <p>
          {org.name}
          {org.phone ? ` · ${org.phone}` : ''}
          {org.email ? ` · ${org.email}` : ''}
        </p>
        {org.footerNote && <p className="mt-1 whitespace-pre-line">{org.footerNote}</p>}
      </footer>
    </article>
  )
}