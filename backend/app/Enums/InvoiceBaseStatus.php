<?php

declare(strict_types=1);

namespace App\Enums;

/**
 * Statut ENREGISTRÉ d'une facture. « Payée », « partiellement payée » et « échue » se déduisent des paiements
 * confirmés et de l'échéance (App\Support\Invoice\InvoiceRules::status) : on ne les stocke pas, pour qu'ils ne se
 * contredisent jamais.
 */
enum InvoiceBaseStatus: string
{
    case Brouillon = 'brouillon';
    case Emise = 'emise';
    case Annulee = 'annulee';
}
