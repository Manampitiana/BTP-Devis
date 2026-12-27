<?php

declare(strict_types=1);

namespace App\Enums;

/** Classement par phase (cahier des charges, 5.6). Mêmes valeurs que src/types/works.ts. */
enum WorkPhase: string
{
    case Preparation = 'preparation';
    case Terrassement = 'terrassement';
    case GrosOeuvre = 'gros_oeuvre';
    case SecondOeuvre = 'second_oeuvre';
    case Finition = 'finition';
    case Exterieur = 'exterieur';
}
