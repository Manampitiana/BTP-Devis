import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { formatDate } from '../../lib/dates'
import { formatAr } from '../../lib/money'
import { formatCompactAr, type PricePointRow } from '../../lib/reports'

/** Évolution d'un prix : en escalier, car un prix reste en vigueur jusqu'au suivant. */
export function PriceLineChart({ data, ariaLabel }: { data: PricePointRow[]; ariaLabel: string }) {
  return (
    <div role="img" aria-label={ariaLabel} className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
          <CartesianGrid stroke="var(--c-trait)" vertical={false} />
          <XAxis
            dataKey="date"
            tickFormatter={(d: string) => formatDate(d).replace(/ \d{4}$/, '')}
            tick={{ fontSize: 12, fill: 'var(--c-doux)' }}
            tickLine={false}
            axisLine={{ stroke: 'var(--c-encre)' }}
          />
          <YAxis
            tickFormatter={formatCompactAr}
            tick={{ fontSize: 12, fill: 'var(--c-doux)' }}
            width={52}
            tickLine={false}
            axisLine={false}
            domain={['auto', 'auto']}
          />
          <Tooltip
            formatter={(v) => formatAr(Number(v))}
            labelFormatter={(d) => formatDate(String(d))}
            contentStyle={{ border: '1px solid var(--c-trait)', borderRadius: 2, background: 'var(--c-blanc)', fontSize: 12 }}
          />
          <Line type="stepAfter" dataKey="price" name="Prix" stroke="var(--c-chantier)" strokeWidth={2} dot={{ r: 3 }} isAnimationActive={false} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  )
}