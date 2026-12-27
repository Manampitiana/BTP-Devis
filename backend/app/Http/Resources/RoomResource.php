<?php

declare(strict_types=1);

namespace App\Http\Resources;

use App\Models\Room;
use App\Support\LocalDate;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * Forme exacte de Room dans src/types/structure.ts : dimensions en mètres, dates AAAA-MM-JJ.
 *
 * @mixin Room
 */
final class RoomResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'projectId' => $this->project_id,
            'levelId' => $this->level_id,
            'name' => $this->name,
            'length' => $this->length,
            'width' => $this->width,
            'height' => $this->height,
            'openings' => $this->openings,
            'source' => $this->source->value,
            'sourceNote' => $this->when($this->source_note !== null, $this->source_note),
            'status' => $this->status->value,
            'recordedBy' => $this->recorded_by_name,
            'recordedAt' => LocalDate::of($this->recorded_at),
            'validatedAt' => $this->when($this->validated_at !== null, LocalDate::of($this->validated_at)),
        ];
    }
}
