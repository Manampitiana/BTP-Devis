<?php

declare(strict_types=1);

namespace App\Http\Resources;

use App\Models\WorkCategory;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * Forme exacte de WorkCategory dans src/types/works.ts.
 *
 * @mixin WorkCategory
 */
final class WorkCategoryResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'code' => $this->code,
            'name' => $this->name,
            'phase' => $this->phase->value,
            'order' => $this->position,
            'active' => $this->active,
        ];
    }
}
