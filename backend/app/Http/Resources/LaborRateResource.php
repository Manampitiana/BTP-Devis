<?php

declare(strict_types=1);

namespace App\Http\Resources;

use App\Models\LaborRate;
use App\Support\LocalDate;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * Forme exacte de LaborRate dans src/types/labor.ts : montants en Ariary entiers.
 *
 * @mixin LaborRate
 */
final class LaborRateResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'name' => $this->name,
            'unit' => $this->unit->value,
            'cost' => $this->cost,
            'price' => $this->price,
            'active' => $this->active,
            'isDemo' => $this->is_demo,
            'updatedAt' => LocalDate::of($this->last_changed_at),
        ];
    }
}
