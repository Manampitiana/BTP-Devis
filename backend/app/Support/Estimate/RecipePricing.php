<?php

declare(strict_types=1);

namespace App\Support\Estimate;

use App\Enums\Unit;
use App\Support\Metre\MetreCalculator;

/**
 * Coût des matériaux d'un ouvrage à partir de sa recette et des prix en vigueur. Copie fidèle de
 * computeRecipeCost (src/lib/recipes.ts), pricePerUseUnit et currentPrice (src/lib/pricing.ts) : le serveur est la
 * référence, l'interface ne fait qu'un aperçu. Classe pure (voir Money).
 *
 * Aucun dosage n'est fourni ici : les quantités viennent de la recette saisie par l'entreprise. Le montant d'un
 * composant est calculé depuis le PRIX D'ACHAT (un seul arrondi) : (quantité avec perte × prix) ÷ facteur.
 *
 * Prix en vigueur : le plus récent dont la date d'effet n'est pas dans le futur ; à date égale, le dernier saisi
 * (corriger un prix = en ajouter un nouveau, qui doit l'emporter).
 */
final class RecipePricing
{
    /**
     * Facteur de conversion unité d'achat → unité d'usage : conversions propres au produit d'abord, puis les seules
     * conversions universelles (t ↔ kg, m³ ↔ L). Null si aucun facteur fiable n'existe.
     *
     * @param  list<array{from?: mixed, to?: mixed, factor?: mixed}>  $extra
     */
    public static function factor(Unit $from, Unit $to, array $extra): ?float
    {
        if ($from === $to) {
            return 1.0;
        }
        foreach ($extra as $rule) {
            if (($rule['from'] ?? null) === $from->value && ($rule['to'] ?? null) === $to->value) {
                $factor = $rule['factor'] ?? null;

                return is_numeric($factor) && (float) $factor > 0 ? (float) $factor : null;
            }
        }

        return Unit::builtInFactor($from, $to);
    }

    public static function symbol(Unit $unit): string
    {
        return match ($unit) {
            Unit::M2 => 'm²',
            Unit::M3 => 'm³',
            default => $unit->value,
        };
    }

    /**
     * Prix en vigueur parmi des prix rangés du plus ancien au plus récent (date d'effet, puis saisie).
     *
     * @param  list<array{effectiveDate: string, price: int}>  $prices
     * @return array{effectiveDate: string, price: int}|null
     */
    public static function currentPrice(array $prices, string $asOf): ?array
    {
        $best = null;
        foreach ($prices as $p) {
            if ($p['effectiveDate'] <= $asOf && ($best === null || $p['effectiveDate'] >= $best['effectiveDate'])) {
                $best = $p;
            }
        }

        return $best;
    }

    /**
     * @param  list<array{materialId: string, quantityPerUnit: float, lossPct: float}>  $components
     * @param  array<string, array{purchaseUnit: Unit, useUnit: Unit, conversions: list<array<string, mixed>>, prices: list<array{effectiveDate: string, price: int}>}>  $materials
     * @return array{total: int, complete: bool, lines: list<array{amount: ?int, issue: ?string}>}
     */
    public static function cost(array $components, array $materials, string $asOf): array
    {
        $lines = [];
        foreach ($components as $c) {
            $lines[] = self::line($c, $materials[$c['materialId']] ?? null, $asOf);
        }

        return [
            'total' => Money::sum(array_map(static fn (array $l): int => $l['amount'] ?? 0, $lines)),
            'complete' => array_reduce($lines, static fn (bool $ok, array $l): bool => $ok && $l['amount'] !== null, true),
            'lines' => $lines,
        ];
    }

    /**
     * @param  array{materialId: string, quantityPerUnit: float, lossPct: float}  $c
     * @param  array{purchaseUnit: Unit, useUnit: Unit, conversions: list<array<string, mixed>>, prices: list<array{effectiveDate: string, price: int}>}|null  $material
     * @return array{amount: ?int, issue: ?string}
     */
    private static function line(array $c, ?array $material, string $asOf): array
    {
        if ($material === null) {
            return ['amount' => null, 'issue' => 'Matériau introuvable'];
        }

        $quantity = $c['quantityPerUnit'];
        $loss = $c['lossPct'];
        if (! is_finite($quantity) || $quantity < 0) {
            return ['amount' => null, 'issue' => 'Quantité invalide'];
        }
        if (! is_finite($loss) || $loss < 0 || $loss > 100) {
            return ['amount' => null, 'issue' => 'Taux de perte invalide (0 à 100)'];
        }
        $withLoss = MetreCalculator::roundQty($quantity * (1 + $loss / 100));

        $current = self::currentPrice($material['prices'], $asOf);
        if ($current === null) {
            return ['amount' => null, 'issue' => 'Prix manquant'];
        }

        $factor = self::factor($material['purchaseUnit'], $material['useUnit'], $material['conversions']);
        if ($factor === null) {
            return ['amount' => null, 'issue' => 'Conversion '.self::symbol($material['purchaseUnit']).' → '.self::symbol($material['useUnit']).' impossible sans facteur défini'];
        }

        // Un seul arrondi, depuis le prix d'achat (même ordre d'opérations que le frontend).
        return ['amount' => Money::roundHalfAway(($withLoss * $current['price']) / $factor), 'issue' => null];
    }
}
