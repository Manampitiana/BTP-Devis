<?php

declare(strict_types=1);

namespace App\Models;

use App\Enums\RecipeStatus;
use App\Enums\Unit;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class WorkItem extends Model
{
    use HasFactory, HasUuids;

    /**
     * Le statut de la recette, sa validation, « active » et « is_demo » ne sont volontairement pas
     * assignables en masse : la validation est une décision humaine, posée par une action dédiée.
     *
     * @var list<string>
     */
    protected $fillable = ['code', 'name', 'category_id', 'unit', 'measure_method', 'structural', 'description'];

    protected function casts(): array
    {
        return [
            'unit' => Unit::class,
            'structural' => 'boolean',
            'recipe_status' => RecipeStatus::class,
            'validated_at' => 'datetime',
            'active' => 'boolean',
            'is_demo' => 'boolean',
        ];
    }

    protected static function booted(): void
    {
        // Jamais de suppression : on désactive.
        static::deleting(static fn (): bool => false);
    }

    /** @return BelongsTo<WorkCategory, $this> */
    public function category(): BelongsTo
    {
        return $this->belongsTo(WorkCategory::class, 'category_id');
    }

    /**
     * Composants de la recette, dans l'ordre saisi.
     *
     * @return HasMany<RecipeComponent, $this>
     */
    public function components(): HasMany
    {
        return $this->hasMany(RecipeComponent::class)->orderBy('position');
    }
}
