<?php

declare(strict_types=1);

namespace Database\Factories;

use App\Models\Material;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<Material>
 */
final class MaterialFactory extends Factory
{
    protected $model = Material::class;

    /**
     * @return array<string, mixed>
     */
    public function definition(): array
    {
        return [
            // Référence fictive : les tests qui vérifient la numérotation passent par l'API.
            'reference' => 'T-'.fake()->unique()->numerify('########'),
            'name' => 'Matériau '.fake()->unique()->numerify('####'),
            'category' => 'Liants',
            'purchase_unit' => 'u',
            'use_unit' => 'u',
            'conversions' => [],
            'status' => 'actif',
        ];
    }
}
