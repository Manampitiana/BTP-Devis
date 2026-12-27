<?php

declare(strict_types=1);

namespace App\Enums;

/**
 * Unités du cahier des charges (section 6.1). Mêmes valeurs que src/lib/units.ts.
 * Règle : aucune conversion sans facteur fiable et explicite.
 */
enum Unit: string
{
    case M = 'm';
    case M2 = 'm2';
    case M3 = 'm3';
    case Kg = 'kg';
    case T = 't';
    case U = 'u';
    case Sac = 'sac';
    case L = 'L';
    case H = 'h';
    case J = 'j';
    case Forfait = 'forfait';

    /**
     * Unités d'un matériau : le temps (h, j) et le forfait relèvent de la main-d'œuvre et des prestations.
     *
     * @return list<self>
     */
    public static function materialUnits(): array
    {
        return [self::M, self::M2, self::M3, self::Kg, self::T, self::U, self::Sac, self::L];
    }

    /**
     * Seules conversions universelles (t ↔ kg, m³ ↔ L). h ↔ j est volontairement absent : la durée d'une
     * journée de travail dépend de l'organisation. Null quand aucune conversion universelle n'existe.
     */
    public static function builtInFactor(self $from, self $to): ?float
    {
        return match ($from->value.'>'.$to->value) {
            't>kg', 'm3>L' => 1000.0,
            'kg>t', 'L>m3' => 0.001,
            default => null,
        };
    }
}
