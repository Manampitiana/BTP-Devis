<?php

declare(strict_types=1);

namespace App\Models;

use App\Enums\MeasurementStatus;
use App\Enums\MetreMethod;
use App\Enums\Unit;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * Une ligne de métré : quelle quantité d'un ouvrage, calculée comment. Le résultat est un instantané, calculé
 * par le SERVEUR (jamais lu de la requête) : voir App\Support\Metre\MetreCalculator.
 */
class MetreLine extends Model
{
    use HasUuids;

    /**
     * Tout est posé par le serveur : calcul, statut, auteur, dates et validation.
     *
     * @var list<string>
     */
    protected $fillable = [];

    protected function casts(): array
    {
        return [
            'method' => MetreMethod::class,
            'inputs' => 'array',
            'result' => 'array',
            'quantity' => 'float',
            'unit' => Unit::class,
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

    /** @return BelongsTo<WorkItem, $this> */
    public function workItem(): BelongsTo
    {
        return $this->belongsTo(WorkItem::class);
    }

    /** @return BelongsTo<Room, $this> */
    public function room(): BelongsTo
    {
        return $this->belongsTo(Room::class);
    }
}
