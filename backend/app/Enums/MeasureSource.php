<?php

declare(strict_types=1);

namespace App\Enums;

/** Provenance d'une dimension (cahier des charges, 5.5 et 6.5). Mêmes valeurs que src/types/structure.ts. */
enum MeasureSource: string
{
    case ReleveChantier = 'releve_chantier';
    case Plan = 'plan';
    case Client = 'client';
    case Estimation = 'estimation';
}
