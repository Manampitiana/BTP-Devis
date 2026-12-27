<?php

declare(strict_types=1);

namespace App\Support\Estimate;

/**
 * Totaux d'un devis (cahier des charges, 7.1). Copie fidèle de computeTotals et validateTotalsParams de
 * src/lib/money.ts : le serveur est la référence, l'interface ne fait qu'un aperçu. Aucun taux fiscal imposé :
 * frais indirects, remise et taxe sont des paramètres de la version.
 *
 * Classe pure (voir Money). Ordre du calcul : coût direct, + frais indirects, − remise, + taxe.
 */
final class Totals
{
    public const CATEGORIES = ['materiaux', 'main_oeuvre', 'transport', 'materiel', 'sous_traitance'];

    /**
     * Message d'erreur, ou null si les trois taux sont corrects (0 à 100).
     *
     * @param  array{overheadPct: float|int, discountPct: float|int, taxPct: float|int}  $params
     */
    public static function paramsError(array $params): ?string
    {
        foreach (['overheadPct', 'discountPct', 'taxPct'] as $name) {
            $v = $params[$name];
            if (! is_finite((float) $v) || $v < 0 || $v > 100) {
                return "Taux invalide : {$name} doit être entre 0 et 100";
            }
        }

        return null;
    }

    /**
     * @param  iterable<array{category: string, quantity: float|int, unitPrice: int}>  $lines
     * @param  array{overheadPct: float|int, discountPct: float|int, taxPct: float|int}  $params
     * @return array{byCategory: array<string, int>, directCost: int, overhead: int, subtotalBeforeDiscount: int, discount: int, subtotalAfterDiscount: int, tax: int, total: int}
     */
    public static function compute(iterable $lines, array $params): array
    {
        $byCategory = array_fill_keys(self::CATEGORIES, 0);
        foreach ($lines as $line) {
            $byCategory[$line['category']] = Money::add(
                $byCategory[$line['category']],
                Money::lineAmount((float) $line['quantity'], (int) $line['unitPrice']),
            );
        }

        $directCost = Money::sum($byCategory);
        $overhead = Money::percentOf($directCost, (float) $params['overheadPct']);
        $subtotalBeforeDiscount = Money::add($directCost, $overhead);
        $discount = Money::percentOf($subtotalBeforeDiscount, (float) $params['discountPct']);
        $subtotalAfterDiscount = $subtotalBeforeDiscount - $discount;
        $tax = Money::percentOf($subtotalAfterDiscount, (float) $params['taxPct']);

        return [
            'byCategory' => $byCategory,
            'directCost' => $directCost,
            'overhead' => $overhead,
            'subtotalBeforeDiscount' => $subtotalBeforeDiscount,
            'discount' => $discount,
            'subtotalAfterDiscount' => $subtotalAfterDiscount,
            'tax' => $tax,
            'total' => Money::add($subtotalAfterDiscount, $tax),
        ];
    }
}
