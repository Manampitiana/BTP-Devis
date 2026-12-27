import { formatAr, type Ariary } from '../../lib/money'

/** Montant en Ariary : chiffres tabulaires, jamais coupé en fin de ligne. */
export function MoneyCell({ value, strong = false }: { value: Ariary; strong?: boolean }) {
  return <span className={strong ? 'num whitespace-nowrap font-semibold' : 'num whitespace-nowrap'}>{formatAr(value)}</span>
}