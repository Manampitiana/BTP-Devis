<?php

declare(strict_types=1);

namespace App\Enums;

/** Annexe B : état d'une mesure. Mêmes valeurs que src/types/structure.ts. */
enum MeasurementStatus: string
{
    case Brouillon = 'brouillon';
    case Calculee = 'calculee';
    case AVerifier = 'a_verifier';
    case Validee = 'validee';
    case Rejetee = 'rejetee';

    /** Une validation ou un rejet est une décision humaine : réservée aux profils qui ont le droit « valider ». */
    public function isDecision(): bool
    {
        return $this === self::Validee || $this === self::Rejetee;
    }
}
