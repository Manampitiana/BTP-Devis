<?php

declare(strict_types=1);

namespace Database\Factories;

use App\Models\Client;
use App\Models\Project;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<Project>
 */
final class ProjectFactory extends Factory
{
    protected $model = Project::class;

    /**
     * @return array<string, mixed>
     */
    public function definition(): array
    {
        return [
            // Référence fictive : les tests qui vérifient la numérotation passent par l'API.
            'reference' => 'T-'.fake()->unique()->numerify('########'),
            'name' => 'Projet '.fake()->unique()->numerify('####'),
            'type' => 'construction_neuve',
            'client_id' => Client::factory(),
            'site_address' => 'Lot 1, Antananarivo',
            'status' => 'brouillon',
        ];
    }

    public function forClient(Client $client): self
    {
        return $this->state(fn (): array => ['client_id' => $client->id]);
    }
}
