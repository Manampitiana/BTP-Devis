<?php

declare(strict_types=1);

namespace App\Models;

use App\Enums\InvoiceBaseStatus;
use App\Enums\InvoiceKind;
use App\Enums\Role;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/**
 * Une facture sur un devis accepté. Tout est posé par le serveur (numéro, références du devis, statut, auteur).
 * Jamais supprimée : on l'annule (et seulement tant qu'elle n'a reçu aucun paiement).
 */
class Invoice extends Model
{
    use HasUuids;

    /** @var list<string> */
    protected $fillable = [];

    protected function casts(): array
    {
        return [
            'estimate_total' => 'integer',
            'amount' => 'integer',
            'kind' => InvoiceKind::class,
            'issue_date' => 'date',
            'due_date' => 'date',
            'base_status' => InvoiceBaseStatus::class,
            'is_demo' => 'boolean',
        ];
    }

    protected static function booted(): void
    {
        static::deleting(static fn (): bool => false);
    }

    /** @return BelongsTo<Estimate, $this> */
    public function estimate(): BelongsTo
    {
        return $this->belongsTo(Estimate::class);
    }

    /**
     * Paiements dans l'ordre où ils sont survenus.
     *
     * @return HasMany<Payment, $this>
     */
    public function payments(): HasMany
    {
        return $this->hasMany(Payment::class)->orderBy('date')->orderBy('recorded_at')->orderBy('id');
    }

    /**
     * Ce que l'utilisateur a le droit de voir. Un compte « client » ne voit que les factures ÉMISES (ou annulées)
     * des projets de SON client, jamais un brouillon : l'isolation est appliquée ici, côté serveur (CA-12).
     *
     * @param  Builder<Invoice>  $query
     * @return Builder<Invoice>
     */
    public function scopeVisibleTo(Builder $query, User $user): Builder
    {
        $query->whereIn('project_id', Project::query()->visibleTo($user)->select('id'));

        if ($user->role === Role::Client) {
            $query->where('base_status', '!=', InvoiceBaseStatus::Brouillon->value);
        }

        return $query;
    }
}
