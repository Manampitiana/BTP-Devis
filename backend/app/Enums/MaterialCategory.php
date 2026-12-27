<?php

declare(strict_types=1);

namespace App\Enums;

/** Catégories de matériaux. Mêmes valeurs (avec accents) que MATERIAL_CATEGORIES dans le frontend. */
enum MaterialCategory: string
{
    case Liants = 'Liants';
    case Granulats = 'Granulats';
    case Maconnerie = 'Maçonnerie';
    case Ferraillage = 'Ferraillage';
    case Bois = 'Bois';
    case Couverture = 'Couverture';
    case Menuiserie = 'Menuiserie';
    case Plomberie = 'Plomberie';
    case Electricite = 'Électricité';
    case Revetements = 'Revêtements';
    case Peinture = 'Peinture';
    case Quincaillerie = 'Quincaillerie';
    case Autre = 'Autre';
}
