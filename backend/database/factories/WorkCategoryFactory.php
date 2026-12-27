<?php

declare(strict_types=1);

namespace Database\Factories;

use App\Models\WorkCategory;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<WorkCategory>
 */
final class WorkCategoryFactory extends Factory
{
    protected $model = WorkCategory::class;

    /**
     * @return array<string, mixed>
     */
    public function definition(): array
    {
        return [
            'code' => 'T'.fake()->unique()->numerify('#####'),
            'name' => 'Lot '.fake()->unique()->numerify('####'),
            'phase' => 'gros_oeuvre',
            'position' => fake()->unique()->numberBetween(1, 30000),
            'active' => true,
        ];
    }
}
