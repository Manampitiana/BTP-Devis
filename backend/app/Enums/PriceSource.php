<?php

declare(strict_types=1);

namespace App\Enums;

/** D'où vient un prix. Mêmes valeurs que src/types/catalog.ts. */
enum PriceSource: string
{
    case DevisFournisseur = 'devis_fournisseur';
    case Facture = 'facture';
    case Marche = 'marche';
    case Estimation = 'estimation';
}
