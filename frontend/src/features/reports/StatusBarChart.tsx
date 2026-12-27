import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { formatAr } from '../../lib/money'
import { formatCompactAr } from '../../lib/reports'

export interface BarDatum {
  label: string
  value: number
}

/**
 * Histogramme d'un montant par catégorie. Le graphique est décoratif pour les lecteurs d'écran :
 * le même contenu doit toujours exister dans un tableau à côté (aria-label = résumé).
 */
export function StatusBarChart({ data, ariaLabel }: { data: BarDatum[]; ariaLabel: string }) {
  return (
    <div role="img" aria-label={ariaLabel} className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid stroke="var(--c-trait)" vertical={false} />
          <XAxis dataKey="label" tick={{ fontSize: 12, fill: 'var(--c-doux)' }} tickLine={false} axisLine={{ stroke: 'var(--c-encre)' }} />
          <YAxis
            tickFormatter={formatCompactAr}
            tick={{ fontSize: 12, fill: 'var(--c-doux)' }}
            width={52}
            tickLine={false}
            axisLine={false}
          />
          <Tooltip
            formatter={(v) => formatAr(Number(v))}
            cursor={{ fill: 'var(--c-beton)' }}
            contentStyle={{ border: '1px solid var(--c-trait)', borderRadius: 2, background: 'var(--c-blanc)', fontSize: 12 }}
          />
          <Bar dataKey="value" name="Montant" fill="var(--c-encre)" isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}