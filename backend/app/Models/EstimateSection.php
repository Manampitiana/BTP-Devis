<?php

declare(strict_types=1);

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use LogicException;

/** Un lot du devis. Mêmes garde-fous que EstimateLine pour une version figée. */
class EstimateSection extends Model
{
    use HasUuids;

    /** @var list<string> */
    protected $fillable = [];

    protected function casts(): array
    {
        return ['position' => 'integer'];
    }

    protected static function booted(): void
    {
        $guard = static function (self $section): void {
            if (! $section->version->status->isEditable()) {
                throw new LogicException('Lot d’une version figée : création d’une nouvelle version requise.');
            }
        };
        static::updating($guard);
        static::deleting($guard);
    }

    /** @return BelongsTo<EstimateVersion, $this> */
    public function version(): BelongsTo
    {
        return $this->belongsTo(EstimateVersion::class, 'estimate_version_id');
    }

    /**
     * @return HasMany<EstimateLine, $this>
     */
    public function lines(): HasMany
    {
        return $this->hasMany(EstimateLine::class, 'estimate_section_id')->orderBy('position');
    }
}
