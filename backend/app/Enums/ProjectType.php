<?php

declare(strict_types=1);

namespace App\Enums;

/** Mêmes valeurs que src/types/project.ts. */
enum ProjectType: string
{
    case ConstructionNeuve = 'construction_neuve';
    case Renovation = 'renovation';
    case Extension = 'extension';
}
