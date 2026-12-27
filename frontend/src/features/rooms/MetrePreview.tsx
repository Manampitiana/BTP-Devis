import { QtyCell } from '../../components/data'
import { formatParam, type RoomCalc } from '../../lib/rooms'

/** Calculs en direct avec formule et paramètres visibles, pour que chaque quantité soit vérifiable. */
export function MetrePreview({ calc, error }: { calc: RoomCalc | null; error?: string }) {
  if (!calc) {
    return (
      <p className="border border-dashed border-trait p-4 text-sm text-doux">
        Renseignez la longueur, la largeur et la hauteur pour voir les calculs.
      </p>
    )
  }

  const lines = [
    { label: 'Surface au sol', result: calc.floorArea },
    { label: 'Périmètre', result: calc.perimeter },
    { label: 'Surface nette des murs', result: calc.wallArea },
    { label: 'Volume', result: calc.volume },
  ]

  return (
    <section className="border border-trait bg-beton p-4" aria-label="Calculs de la pièce">
      <p className="mb-2 text-sm font-semibold">Calculs</p>
      <dl className="divide-y divide-trait">
        {lines.map(({ label, result }) => (
          <div key={label} className="py-2">
            <div className="flex items-baseline justify-between gap-4">
              <dt className="text-sm">{label}</dt>
              <dd className="text-sm font-semibold">
                {result.ok ? <QtyCell value={result.value.value} unit={result.value.unit} /> : <span className="text-brique">—</span>}
              </dd>
            </div>
            <p className="num mt-0.5 text-xs text-doux">
              {result.ok
                ? `${result.value.formula}  ·  ${Object.entries(result.value.params)
                    .map(([k, v]) => `${k} = ${formatParam(v)}`)
                    .join('  ·  ')}`
                : result.error}
            </p>
          </div>
        ))}
      </dl>
      {error && (
        <p role="alert" className="field-error mt-2">
          {error}
        </p>
      )}
    </section>
  )
}