<?php

declare(strict_types=1);

namespace App\Support\Tracking;

use App\Support\Estimate\Money;
use App\Support\Estimate\Totals;

/**
 * Suivi réel : budget du devis accepté comparé aux dépenses engagées et dépensées. Copie fidèle de src/lib/tracking.ts
 * (même seuil, mêmes états, mêmes arrondis) : le serveur est la référence, l'interface ne fait qu'aperçu. Classe pure,
 * vérifiée par TrackingVectorsTest qui rejoue des cas produits par le code TypeScript
 * (tests/Fixtures/tracking_vectors.json, voir frontend/verification/gen-tracking-vectors.ts).
 *
 * Le budget de référence est le COÛT DIRECT du devis accepté (frais, remise et taxe n'en font pas partie). Les montants
 * du budget viennent des totaux du devis (Totals), pas d'un recalcul ici.
 */
final class TrackingRules
{
    /** Seuil d'alerte « proche du plafond », en % du budget. Paramètre, pas une norme. */
    public const ALERT_THRESHOLD_PCT = 90;

    public const NO_LOT = 'Hors lot';

    /** Pourcentage à une décimale ; null si le total est nul. */
    public static function percent(int $part, int $whole): ?float
    {
        return $whole > 0 ? floor(($part * 1000) / $whole + 0.5) / 10 : null;
    }

    /** ok, proche, depasse ou hors_budget. */
    public static function state(int $budget, int $committed): string
    {
        if ($budget === 0 && $committed > 0) {
            return 'hors_budget';
        }
        if ($committed > $budget) {
            return 'depasse';
        }
        if ($budget > 0 && $committed * 100 >= $budget * self::ALERT_THRESHOLD_PCT) {
            return 'proche';
        }

        return 'ok';
    }

    /**
     * @param  list<array{state: string, amount: int}>  $expenses
     * @return array{key: string, budget: int, engaged: int, spent: int, remaining: int, usedPct: ?float, state: string}
     */
    public static function row(string $key, int $budget, array $expenses): array
    {
        $engaged = self::total($expenses, 'engage');
        $spent = self::total($expenses, 'depense');
        $committed = Money::add($engaged, $spent);

        return [
            'key' => $key, 'budget' => $budget, 'engaged' => $engaged, 'spent' => $spent,
            'remaining' => $budget - $committed, 'usedPct' => self::percent($committed, $budget), 'state' => self::state($budget, $committed),
        ];
    }

    /**
     * Écart global d'un projet : coût direct du devis de référence contre l'engagé et le dépensé.
     *
     * @param  list<array{state: string, amount: int}>  $expenses
     * @return array{key: string, budget: int, engaged: int, spent: int, remaining: int, usedPct: ?float, state: string}
     */
    public static function project(int $directCost, array $expenses): array
    {
        return self::row('projet', $directCost, $expenses);
    }

    /**
     * Une ligne par catégorie qui a un budget ou des dépenses.
     *
     * @param  array<string, int>|null  $budgetByCategory  null : pas de devis de référence
     * @param  list<array{state: string, amount: int, category: string}>  $expenses
     * @return list<array{key: string, budget: int, engaged: int, spent: int, remaining: int, usedPct: ?float, state: string}>
     */
    public static function byCategory(?array $budgetByCategory, array $expenses): array
    {
        $rows = [];
        foreach (Totals::CATEGORIES as $category) {
            $row = self::row(
                $category,
                $budgetByCategory[$category] ?? 0,
                array_values(array_filter($expenses, static fn (array $e): bool => $e['category'] === $category)),
            );
            if ($row['budget'] > 0 || $row['engaged'] > 0 || $row['spent'] > 0) {
                $rows[] = $row;
            }
        }

        return $rows;
    }

    /**
     * Une ligne par lot du devis, plus « Hors lot » pour les dépenses sans lot connu.
     *
     * @param  list<array{name: string, total: int}>  $sections
     * @param  list<array{state: string, amount: int, lot: ?string}>  $expenses
     * @return list<array{key: string, budget: int, engaged: int, spent: int, remaining: int, usedPct: ?float, state: string}>
     */
    public static function byLot(array $sections, array $expenses): array
    {
        $names = array_column($sections, 'name');
        $rows = [];
        foreach ($sections as $s) {
            $rows[] = self::row($s['name'], $s['total'], array_values(array_filter($expenses, static fn (array $e): bool => $e['lot'] === $s['name'])));
        }
        $orphans = array_values(array_filter($expenses, static fn (array $e): bool => $e['lot'] === null || $e['lot'] === '' || ! in_array($e['lot'], $names, true)));
        if ($orphans !== []) {
            $rows[] = self::row(self::NO_LOT, 0, $orphans);
        }

        return $rows;
    }

    /**
     * Marges prévisionnelle et réelle. Revenu prévu = sous-total après remise, taxes exclues (une taxe n'est pas une marge).
     *
     * @param  array{directCost: int, subtotalAfterDiscount: int}|null  $totals  null : pas de devis de référence
     * @param  list<array{state: string, amount: int}>  $expenses
     * @return array{revenue: int, budgetCost: int, plannedMargin: int, plannedMarginPct: ?float, engaged: int, spent: int, actualMargin: int, actualMarginPct: ?float, forecastMargin: int}
     */
    public static function margins(?array $totals, array $expenses): array
    {
        $revenue = $totals['subtotalAfterDiscount'] ?? 0;
        $budgetCost = $totals['directCost'] ?? 0;
        $engaged = self::total($expenses, 'engage');
        $spent = self::total($expenses, 'depense');

        return [
            'revenue' => $revenue,
            'budgetCost' => $budgetCost,
            'plannedMargin' => $revenue - $budgetCost,
            'plannedMarginPct' => self::percent($revenue - $budgetCost, $revenue),
            'engaged' => $engaged,
            'spent' => $spent,
            'actualMargin' => $revenue - $spent,
            'actualMarginPct' => self::percent($revenue - $spent, $revenue),
            'forecastMargin' => $revenue - $spent - $engaged,
        ];
    }

    /** @param  list<array{state: string, amount: int}>  $expenses */
    private static function total(array $expenses, string $state): int
    {
        return Money::sum(array_map(
            static fn (array $e): int => $e['amount'],
            array_filter($expenses, static fn (array $e): bool => $e['state'] === $state),
        ));
    }
}
