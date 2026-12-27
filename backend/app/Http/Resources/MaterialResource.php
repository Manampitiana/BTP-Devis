<?php

declare(strict_types=1);

namespace App\Http\Resources;

use App\Models\Material;
use App\Support\LocalDate;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * Forme exacte de Material dans src/types/catalog.ts.
 *
 * @mixin Material
 */
final class MaterialResource extends JsonResource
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
            'category' => $this->category->value,
            'specification' => $this->when($this->specification !== null, $this->specification),
            'brand' => $this->when($this->brand !== null, $this->brand),
            'purchaseUnit' => $this->purchase_unit->value,
            'useUnit' => $this->use_unit->value,
            'conversions' => $this->conversions,
            'status' => $this->status->value,
            'isDemo' => $this->is_demo,
            'createdAt' => LocalDate::of($this->created_at),
        ];
    }
}
