<?php

declare(strict_types=1);

namespace App\Models;

use App\Enums\PaymentMethod;
use App\Enums\PaymentStatus;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use LogicException;

/**
 * Un paiement. Tout est posé par le serveur. Garde-fou : seul le STATUT change après l'enregistrement ; le montant,
 * la date, le moyen et la facture ne se modifient jamais, et un paiement ne se supprime pas.
 */
class Payment extends Model
{
    use HasUuids;

    /** Champs qui ne changent plus une fois le paiement enregistré. */
    private const FROZEN = ['invoice_id', 'amount', 'date', 'method', 'reference', 'note'];

    /** @var list<string> */
    protected $fillable = [];

    protected function casts(): array
    {
        return [
            'amount' => 'integer',
            'date' => 'date',
            'method' => PaymentMethod::class,
            'status' => PaymentStatus::class,
            'recorded_at' => 'datetime',
        ];
    }

    protected static function booted(): void
    {
        static::updating(static function (self $payment): void {
            if ($payment->isDirty(self::FROZEN)) {
                throw new LogicException('Un paiement enregistré ne se modifie pas : rejetez-le ou remboursez-le, puis enregistrez-en un nouveau.');
            }
        });
        static::deleting(static fn (): bool => false);
    }

    /** @return BelongsTo<Invoice, $this> */
    public function invoice(): BelongsTo
    {
        return $this->belongsTo(Invoice::class);
    }
}
