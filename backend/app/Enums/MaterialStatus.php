<?php

declare(strict_types=1);

namespace App\Enums;

/** Annexe B : matériau actif, inactif ou archivé. */
enum MaterialStatus: string
{
    case Actif = 'actif';
    case Inactif = 'inactif';
    case Archive = 'archive';
}
