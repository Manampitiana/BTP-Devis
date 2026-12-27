<?php

declare(strict_types=1);

namespace Database\Factories;

use App\Models\LaborRate;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<LaborRate>
 */
final class LaborRateFactory extends Factory
{
    protected $model = LaborRate::class;

    /**
     * @return array<string, mixed>
     */
    public function definition(): array
    {
        return [
            'name' => 'Métier '.fake()->unique()->numerify('####'),
            'unit' => 'j',
            'cost' => 10000,
            'price' => 15000,
            'active' => true,
            'last_changed_at' => now(),
        ];
    }
}
