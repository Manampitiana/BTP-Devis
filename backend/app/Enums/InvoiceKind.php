<?php

declare(strict_types=1);

namespace App\Enums;

/** Nature d'une facture sur un devis accepté. Mêmes valeurs que src/types/invoice.ts. */
enum InvoiceKind: string
{
    case Acompte = 'acompte';
    case Intermediaire = 'intermediaire';
    case Solde = 'solde';
}
