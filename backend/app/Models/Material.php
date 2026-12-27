<?php

declare(strict_types=1);

namespace App\Models;

use App\Enums\MaterialCategory;
use App\Enums\MaterialStatus;
use App\Enums\Unit;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Material extends Model
{
    use HasFactory, HasUuids;

    /**
     * La référence, le statut et « is_demo » ne sont volontairement pas assignables en masse :
     * la référence est attribuée par le serveur, le statut ne change que par l'action dédiée.
     *
     * @var list<string>
     */
    protected $fillable = ['name', 'category', 'specification', 'brand', 'purchase_unit', 'use_unit', 'conversions'];

    protected function casts(): array
    {
        return [
            'category' => MaterialCategory::class,
            'purchase_unit' => Unit::class,
            'use_unit' => Unit::class,
            'conversions' => 'array',
            'status' => MaterialStatus::class,
            'is_demo' => 'boolean',
        ];
    }

    protected static function booted(): void
    {
        // Jamais de suppression : on archive.
        static::deleting(static fn (): bool => false);
    }

    /**
     * Historique des prix, du plus ancien au plus récent.
     *
     * @return HasMany<MaterialPrice, $this>
     */
    public function prices(): HasMany
    {
        return $this->hasMany(MaterialPrice::class)->orderBy('effective_date')->orderBy('recorded_at')->orderBy('id');
    }
}
