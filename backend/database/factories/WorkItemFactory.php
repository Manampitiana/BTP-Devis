<?php

declare(strict_types=1);

namespace Database\Factories;

use App\Models\WorkCategory;
use App\Models\WorkItem;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<WorkItem>
 */
final class WorkItemFactory extends Factory
{
    protected $model = WorkItem::class;

    /**
     * @return array<string, mixed>
     */
    public function definition(): array
    {
        return [
            'code' => 'W'.fake()->unique()->numerify('#####'),
            'name' => 'Ouvrage '.fake()->unique()->numerify('####'),
            'category_id' => WorkCategory::factory(),
            'unit' => 'm2',
            'measure_method' => 'Surface nette mesurée sur le plan, ouvertures déduites.',
            'structural' => false,
            'recipe_status' => 'brouillon',
            'active' => true,
        ];
    }
}
