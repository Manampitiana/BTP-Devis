<?php

declare(strict_types=1);

namespace App\Http\Resources;

use App\Models\Project;
use App\Support\LocalDate;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * Forme exacte de src/types/project.ts : champs en camelCase, champs facultatifs absents quand ils sont vides,
 * dates AAAA-MM-JJ.
 *
 * @mixin Project
 */
final class ProjectResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'reference' => $this->reference,
            'name' => $this->name,
            'type' => $this->type->value,
            'description' => $this->when($this->description !== null, $this->description),
            'clientId' => $this->client_id,
            'siteAddress' => $this->site_address,
            'plannedStart' => $this->when($this->planned_start !== null, $this->planned_start?->toDateString()),
            'plannedEnd' => $this->when($this->planned_end !== null, $this->planned_end?->toDateString()),
            'actualStart' => $this->when($this->actual_start !== null, $this->actual_start?->toDateString()),
            'actualEnd' => $this->when($this->actual_end !== null, $this->actual_end?->toDateString()),
            'surfaceM2' => $this->when($this->surface_m2 !== null, $this->surface_m2),
            'levels' => $this->when($this->levels_count !== null, $this->levels_count),
            'manager' => $this->when($this->manager !== null, $this->manager),
            'status' => $this->status->value,
            'isDemo' => $this->is_demo,
            'createdAt' => LocalDate::of($this->created_at),
        ];
    }
}
