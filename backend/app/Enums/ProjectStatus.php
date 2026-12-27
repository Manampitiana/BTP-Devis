<?php

declare(strict_types=1);

namespace App\Enums;

/** Annexe B du cahier des charges. Mêmes valeurs que src/types/project.ts. */
enum ProjectStatus: string
{
    case Brouillon = 'brouillon';
    case Etude = 'etude';
    case Valide = 'valide';
    case EnCours = 'en_cours';
    case Suspendu = 'suspendu';
    case Termine = 'termine';
    case Archive = 'archive';
}
