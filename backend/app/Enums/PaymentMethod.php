<?php

declare(strict_types=1);

namespace App\Enums;

/** Moyen de paiement. Mêmes valeurs que src/types/invoice.ts. */
enum PaymentMethod: string
{
    case Especes = 'especes';
    case Virement = 'virement';
    case Cheque = 'cheque';
    case MobileMoney = 'mobile_money';
}
