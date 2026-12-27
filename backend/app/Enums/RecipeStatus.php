<?php

declare(strict_types=1);

namespace App\Enums;

/**
 * Une recette n'est utilisable dans un devis que lorsqu'elle est validée par une personne qualifiée.
 * Mêmes valeurs que src/types/works.ts.
 */
enum RecipeStatus: string
{
    case Brouillon = 'brouillon';
    case AVerifier = 'a_verifier';
    case Validee = 'validee';
}
