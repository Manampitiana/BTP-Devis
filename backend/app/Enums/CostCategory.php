<?php

declare(strict_types=1);

namespace App\Enums;

/** Catégorie de coût d'une ligne (cahier des charges, 7.1). Mêmes valeurs que src/lib/money.ts. */
enum CostCategory: string
{
    case Materiaux = 'materiaux';
    case MainOeuvre = 'main_oeuvre';
    case Transport = 'transport';
    case Materiel = 'materiel';
    case SousTraitance = 'sous_traitance';
}
