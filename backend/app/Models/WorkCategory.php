<?php

declare(strict_types=1);

namespace App\Models;

use App\Enums\WorkPhase;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class WorkCategory extends Model
{
    use HasFactory, HasUuids;

    /**
     * La position, « active » et « is_demo » ne sont volontairement pas assignables en masse :
     * la position est attribuée par le serveur, l'activation passe par l'action dédiée.
     *
     * @var list<string>
     */
    protected $fillable = ['code', 'name', 'phase'];

    protected function casts(): array
    {
        return [
            'phase' => WorkPhase::class,
            'position' => 'integer',
            'active' => 'boolean',
            'is_demo' => 'boolean',
        ];
    }

    protected static function booted(): void
    {
        // Jamais de suppression : on désactive.
        static::deleting(static fn (): bool => false);
    }

    /** @return HasMany<WorkItem, $this> */
    public function items(): HasMany
    {
        return $this->hasMany(WorkItem::class, 'category_id');
    }
}
