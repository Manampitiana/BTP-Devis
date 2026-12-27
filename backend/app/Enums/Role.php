<?php

declare(strict_types=1);


namespace App\Enums;

enum Role: string
{
    case Admin = 'admin';
    case Responsable = 'responsable';
    case Metreur = 'metreur';
    case Commercial = 'commercial';
    case Comptable = 'comptable';
    case Magasinier = 'magasinier';
    case Client = 'client';
}
