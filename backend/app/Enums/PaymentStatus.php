<?php

declare(strict_types=1);

namespace App\Enums;

/** Annexe B : en attente, confirmé, rejeté, remboursé. Mêmes transitions que PAYMENT_TRANSITIONS (src/lib/invoices.ts). */
enum PaymentStatus: string
{
    case EnAttente = 'en_attente';
    case Confirme = 'confirme';
    case Rejete = 'rejete';
    case Rembourse = 'rembourse';

    /** @return list<self> */
    public function transitions(): array
    {
        return match ($this) {
            self::EnAttente => [self::Confirme, self::Rejete],
            self::Confirme => [self::Rembourse],
            default => [],
        };
    }

    public function canBecome(self $to): bool
    {
        return in_array($to, $this->transitions(), true);
    }
}
