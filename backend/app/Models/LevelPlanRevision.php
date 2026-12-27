<?php

declare(strict_types=1);

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use LogicException;

/** Une révision enregistrée d'un plan. Immuable : jamais modifiée ni supprimée à la main (seul l'élagage de l'historique la retire). */
class LevelPlanRevision extends Model
{
    use HasUuids;

    public $timestamps = false;

    /** @var list<string> */
    protected $fillable = [];

    protected function casts(): array
    {
        return ['revision' => 'integer', 'document' => 'array', 'saved_at' => 'datetime'];
    }

    protected static function booted(): void
    {
        static::updating(static function (): void {
            throw new LogicException('Une révision de plan ne se modifie pas.');
        });
    }

    /** @return BelongsTo<LevelPlan, $this> */
    public function plan(): BelongsTo
    {
        return $this->belongsTo(LevelPlan::class, 'level_plan_id');
    }
}
