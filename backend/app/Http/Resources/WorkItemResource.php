<?php

declare(strict_types=1);

namespace App\Http\Resources;

use App\Models\RecipeComponent;
use App\Models\WorkItem;
use App\Support\LocalDate;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * Forme exacte de WorkItem dans src/types/works.ts, recette comprise. Charger la relation « components »
 * avant d'utiliser cette ressource.
 *
 * @mixin WorkItem
 */
final class WorkItemResource extends JsonResource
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
            'categoryId' => $this->category_id,
            'unit' => $this->unit->value,
            'measureMethod' => $this->measure_method,
            'structural' => $this->structural,
            'description' => $this->when($this->description !== null, $this->description),
            'components' => $this->components->map(static fn (RecipeComponent $c): array => [
                'id' => $c->id,
                'materialId' => $c->material_id,
                'quantityPerUnit' => $c->quantity_per_unit,
                'lossPct' => $c->loss_pct,
                'technicalRef' => $c->technical_ref,
            ])->map(static fn (array $c): array => array_filter($c, static fn ($v): bool => $v !== null))->values()->all(),
            'recipeStatus' => $this->recipe_status->value,
            'validatedBy' => $this->when($this->validated_by_name !== null, $this->validated_by_name),
            'validatedAt' => $this->when($this->validated_at !== null, LocalDate::of($this->validated_at)),
            'active' => $this->active,
            'isDemo' => $this->is_demo,
        ];
    }
}
