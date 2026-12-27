<?php

declare(strict_types=1);

namespace App\Models;

use App\Enums\CostCategory;
use App\Enums\EstimateLineSource;
use App\Enums\Unit;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use LogicException;

/**
 * Ligne de devis : un INSTANTANÉ (désignation, unité, quantité, prix). Tous les champs sont posés par le serveur
 * (App\Services\EstimateContent). Garde-fou : une ligne d'une version figée ne s'écrit ni ne se supprime par Eloquent.
 */
class EstimateLine extends Model
{
    use HasUuids;

    /** @var list<string> */
    protected $fillable = [];

    protected function casts(): array
    {
        return [
            'position' => 'integer',
            'quantity' => 'float',
            'unit_price' => 'integer',
            'unit' => Unit::class,
            'category' => CostCategory::class,
            'source' => EstimateLineSource::class,
        ];
    }

    protected static function booted(): void
    {
        $guard = static function (self $line): void {
            if (! $line->section->version->status->isEditable()) {
                throw new LogicException('Ligne d’une version figée : création d’une nouvelle version requise.');
            }
        };
        static::updating($guard);
        static::deleting($guard);
    }

    /** @return BelongsTo<EstimateSection, $this> */
    public function section(): BelongsTo
    {
        return $this->belongsTo(EstimateSection::class, 'estimate_section_id');
    }
}
