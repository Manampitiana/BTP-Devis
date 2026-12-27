<?php

declare(strict_types=1);

namespace App\Models;

use App\Enums\PriceSource;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * Un prix daté, par unité d'achat. En ajout seul : un prix ne se modifie ni ne se supprime,
 * on en ajoute un nouveau (l'historique est conservé). Tous les champs sont posés par le serveur.
 */
class MaterialPrice extends Model
{
    use HasUuids;

    /** @var list<string> */
    protected $fillable = [];

    protected function casts(): array
    {
        return [
            'price' => 'integer',
            'effective_date' => 'date',
            'source' => PriceSource::class,
            'recorded_at' => 'datetime',
        ];
    }

    protected static function booted(): void
    {
        // Garde-fou applicatif ; en production, retirer aussi UPDATE et DELETE à l'utilisateur MySQL.
        static::updating(static fn (): bool => false);
        static::deleting(static fn (): bool => false);
    }

    /** @return BelongsTo<Material, $this> */
    public function material(): BelongsTo
    {
        return $this->belongsTo(Material::class);
    }

    /** @return BelongsTo<Supplier, $this> */
    public function supplier(): BelongsTo
    {
        return $this->belongsTo(Supplier::class);
    }
}
