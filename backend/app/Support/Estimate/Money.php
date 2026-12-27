<?php

declare(strict_types=1);

namespace App\Support\Estimate;

use OverflowException;

/**
 * Montants en Ariary : ENTIERS uniquement. Copie fidèle de src/lib/money.ts (roundAr, lineAmount, percentOf), mais
 * en arithmétique entière : aucun nombre flottant dans un montant. Chaque montant dérivé est arrondi une seule
 * fois, « demi vers le haut » (symétrique pour les montants négatifs).
 *
 * Classe pure (aucune dépendance au framework) : vérifiée par EstimateMoneyTest, qui rejoue des cas produits par
 * le code TypeScript (tests/Fixtures/money_vectors.json). Un dépassement de capacité lève OverflowException au lieu
 * de produire un montant faux.
 */
final class Money
{
    /** Arrondi à l'entier le plus proche, demi à l'écart de zéro (équivalent de Math.sign(n) * Math.round(Math.abs(n))). */
    public static function roundHalfAway(float $n): int
    {
        $abs = (int) floor(abs($n) + 0.5);

        return $n < 0 ? -$abs : $abs;
    }

    public static function add(int $a, int $b): int
    {
        $r = $a + $b;
        if (! is_int($r)) {
            throw new OverflowException('Montant trop élevé');
        }

        return $r;
    }

    /** @param iterable<int> $values */
    public static function sum(iterable $values): int
    {
        $total = 0;
        foreach ($values as $v) {
            $total = self::add($total, $v);
        }

        return $total;
    }

    private static function mul(int $a, int $b): int
    {
        if ($a === 0 || $b === 0) {
            return 0;
        }
        $p = $a * $b;
        if (! is_int($p) || intdiv($p, $b) !== $a) {
            throw new OverflowException('Montant trop élevé');
        }

        return $p;
    }

    /** Quantité ramenée en millièmes (entier). */
    public static function milli(float $quantity): int
    {
        return self::roundHalfAway($quantity * 1000);
    }

    /** Montant d'une ligne = quantité × prix unitaire, arrondi une seule fois. */
    public static function lineAmount(float $quantity, int $unitPrice): int
    {
        $product = self::mul(abs(self::milli($quantity)), abs($unitPrice));
        if ($product > PHP_INT_MAX - 500) {
            throw new OverflowException('Montant trop élevé');
        }
        $amount = intdiv($product + 500, 1000);

        return (self::milli($quantity) < 0) !== ($unitPrice < 0) ? -$amount : $amount;
    }

    /** Pourcentage d'une base, taux à 2 décimales au plus (7,5 % = 750 points de base). */
    public static function percentOf(int $base, float $ratePct): int
    {
        $basisPoints = self::roundHalfAway($ratePct * 100);
        $abs = abs($base);
        $q = intdiv($abs, 10000);
        $r = $abs % 10000;
        // base × bp / 10000 = q × bp + r × bp / 10000 : la partie entière est exacte, seul le reste est arrondi.
        $value = self::add(self::mul($q, $basisPoints), intdiv($r * $basisPoints + 5000, 10000));

        return $base < 0 ? -$value : $value;
    }
}
