<?php

declare(strict_types=1);

namespace App\Models;

use App\Enums\MeasurementStatus;
use App\Enums\MeasureSource;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class Room extends Model
{
    use HasUuids;

    /**
     * Le projet, l'auteur, les dates et la validation sont posés par le serveur (traçabilité) :
     * jamais assignables depuis une requête.
     *
     * @var list<string>
     */
    protected $fillable = ['name', 'length', 'width', 'height', 'openings', 'source', 'source_note'];

    protected function casts(): array
    {
        return [
            'length' => 'float',
            'width' => 'float',
            'height' => 'float',
            'openings' => 'array',
            'source' => MeasureSource::class,
            'status' => MeasurementStatus::class,
            'recorded_at' => 'datetime',
            'validated_at' => 'datetime',
        ];
    }

    /** @return BelongsTo<Project, $this> */
    public function project(): BelongsTo
    {
        return $this->belongsTo(Project::class);
    }

    /** @return BelongsTo<Level, $this> */
    public function level(): BelongsTo
    {
        return $this->belongsTo(Level::class);
    }
}
