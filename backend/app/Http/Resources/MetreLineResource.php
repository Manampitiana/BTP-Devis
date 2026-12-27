<?php

declare(strict_types=1);

namespace App\Http\Resources;

use App\Models\MetreLine;
use App\Support\LocalDate;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * Forme exacte de MetreLine dans src/types/metre.ts. « inputs » et « params » sont toujours des objets JSON
 * (jamais « [] » quand ils sont vides), comme le frontend les attend.
 *
 * @mixin MetreLine
 */
final class MetreLineResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        $result = $this->result;
        $result['params'] = (object) ($result['params'] ?? []);

        return [
            'id' => $this->id,
            'projectId' => $this->project_id,
            'workItemId' => $this->work_item_id,
            'roomId' => $this->when($this->room_id !== null, $this->room_id),
            'method' => $this->method->value,
            'inputs' => (object) ($this->inputs ?? []),
            'result' => $result,
            'status' => $this->status->value,
            'note' => $this->when($this->note !== null, $this->note),
            'recordedBy' => $this->recorded_by_name,
            'recordedAt' => LocalDate::of($this->recorded_at),
            'validatedBy' => $this->when($this->validated_by_name !== null, $this->validated_by_name),
            'validatedAt' => $this->when($this->validated_at !== null, LocalDate::of($this->validated_at)),
        ];
    }
}
