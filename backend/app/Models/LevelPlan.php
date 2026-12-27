<?php

declare(strict_types=1);

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/** Plan d'un niveau : le document courant et son numéro de révision. Tout est posé par le serveur. */
class LevelPlan extends Model
{
    use HasUuids;

    /** @var list<string> */
    protected $fillable = [];

    protected function casts(): array
    {
        return ['revision' => 'integer', 'document' => 'array'];
    }

    /** @return BelongsTo<Level, $this> */
    public function level(): BelongsTo
    {
        return $this->belongsTo(Level::class);
    }

    /** @return HasMany<LevelPlanRevision, $this> */
    public function revisions(): HasMany
    {
        return $this->hasMany(LevelPlanRevision::class)->orderByDesc('revision');
    }
}
