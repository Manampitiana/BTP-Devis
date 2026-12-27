<?php

declare(strict_types=1);

namespace App\Enums;

/**
 * Engagé : commande ou promesse de paiement, pas encore payée. Dépensé : argent réellement sorti. Le suivi distingue
 * les deux (cahier des charges, 5.13). Mêmes valeurs que src/types/expense.ts.
 */
enum ExpenseState: string
{
    case Engage = 'engage';
    case Depense = 'depense';
}
