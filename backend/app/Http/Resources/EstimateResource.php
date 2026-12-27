<?php

declare(strict_types=1);

namespace App\Http\Resources;

use App\Models\Estimate;
use App\Support\LocalDate;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * Forme exacte d'Estimate dans src/types/estimate.ts. Les versions (et leurs sections) doivent être chargées,
 * Estimate::scopeWithContentFor le fait en filtrant ce que le compte « client » a le droit de voir.
 *
 * @mixin Estimate
 */
final class EstimateResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'projectId' => $this->project_id,
            'number' => $this->number,
            'title' => $this->title,
            'versions' => EstimateVersionResource::collection($this->versions)->resolve($request),
            'isDemo' => $this->is_demo,
            'createdAt' => LocalDate::of($this->created_at),
        ];
    }
}
