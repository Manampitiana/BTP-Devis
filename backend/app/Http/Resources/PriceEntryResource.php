<?php

declare(strict_types=1);

namespace App\Http\Resources;

use App\Models\MaterialPrice;
use App\Support\LocalDate;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * Forme exacte de PriceEntry dans src/types/catalog.ts : prix en Ariary entiers, dates AAAA-MM-JJ.
 *
 * @mixin MaterialPrice
 */
final class PriceEntryResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'materialId' => $this->material_id,
            'price' => $this->price,
            'effectiveDate' => $this->effective_date->toDateString(),
            'supplier' => $this->when($this->supplier_name !== null, $this->supplier_name),
            'supplierId' => $this->when($this->supplier_id !== null, $this->supplier_id),
            'region' => $this->region,
            'source' => $this->source->value,
            'sourceNote' => $this->when($this->source_note !== null, $this->source_note),
            'recordedBy' => $this->recorded_by_name,
            'recordedAt' => LocalDate::of($this->recorded_at),
        ];
    }
}
