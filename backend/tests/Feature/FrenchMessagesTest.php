<?php

declare(strict_types=1);

namespace Tests\Feature;

use Illuminate\Support\Arr;
use Tests\TestCase;

/** Les messages de validation sont en français, sans règle oubliée. */
final class FrenchMessagesTest extends TestCase
{
    public function test_toutes_les_regles_sont_traduites(): void
    {
        $english = require base_path('vendor/laravel/framework/src/Illuminate/Translation/lang/en/validation.php');
        $french = require lang_path('fr/validation.php');
        $missing = array_diff(
            array_keys(Arr::dot(Arr::except($english, ['custom', 'attributes']))),
            array_keys(Arr::dot($french)),
        );

        $this->assertSame([], array_values($missing));
    }

    public function test_message_affiche_en_francais_avec_le_nom_du_champ(): void
    {
        $this->postJson('/api/v1/auth/forgot-password', [])
            ->assertStatus(422)
            ->assertJsonPath('errors.email.0', 'Le champ « adresse e-mail » est obligatoire.');
    }
}
