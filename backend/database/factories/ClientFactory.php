<?php

declare(strict_types=1);

namespace Database\Factories;

use App\Models\Client;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<Client>
 */
final class ClientFactory extends Factory
{
    protected $model = Client::class;

    /**
     * @return array<string, mixed>
     */
    public function definition(): array
    {
        return [
            'type' => 'particulier',
            'name' => fake()->name(),
            'phone' => '+261 34 00 '.fake()->numerify('### ##'),
            // Adresse sans nom propre : une recherche de test ne doit jamais tomber dessus par hasard.
            'email' => fake()->unique()->numerify('client####@exemple.mg'),
            'billing_address' => fake()->streetAddress().', Antananarivo',
        ];
    }

    public function entreprise(): self
    {
        return $this->state(fn (): array => [
            'type' => 'entreprise',
            'name' => 'Société '.fake()->lastName(),
            'contact_name' => fake()->name(),
            'nif' => fake()->numerify('##########'),
            'stat' => fake()->numerify('##############'),
        ]);
    }
}
