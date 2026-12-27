<?php

declare(strict_types=1);

namespace App\Enums;

/** Origine d'une ligne de devis. Mêmes valeurs que src/types/estimate.ts. */
enum EstimateLineSource: string
{
    case Manual = 'manual';
    case Metre = 'metre';
    case Labor = 'labor';
}
