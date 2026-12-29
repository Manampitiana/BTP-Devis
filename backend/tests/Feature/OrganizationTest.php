<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Enums\Role;
use App\Models\AuditEvent;
use App\Models\Client;
use App\Models\Organization;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\CreatesUsers;
use Tests\TestCase;

/** Profil de l'entreprise : lecture pour tous les comptes connectés, écriture réservée à l'administrateur. */
final class OrganizationTest extends TestCase
{
    use CreatesUsers;
    use RefreshDatabase;

    /** @param array<string, mixed> $o */
    private function input(array $o = []): array
    {
        return array_merge(['name' => 'Entreprise Test', 'address' => 'Lot 12, Antananarivo'], $o);
    }

    public function test_un_visiteur_non_connecte_est_refuse(): void
    {
        $this->getJson('/api/v1/organization')->assertStatus(401);
        $this->putJson('/api/v1/organization', $this->input())->assertStatus(401);
    }

    public function test_tout_compte_connecte_lit_le_profil_de_demonstration(): void
    {
        foreach ([Role::Admin, Role::Responsable, Role::Metreur, Role::Commercial, Role::Comptable, Role::Magasinier] as $role) {
            $this->actingAsRole($role);
            $this->getJson('/api/v1/organization')->assertOk()->assertJsonPath('data.isDemo', true)->assertJsonPath('data.name', 'Entreprise démo BTP');
        }
        // Le compte client lit aussi l'en-tête des documents qu'il consulte.
        $this->actingAsRole(Role::Client, Client::factory()->create()->id);
        $data = $this->getJson('/api/v1/organization')->assertOk()->json('data');
        $this->assertSame('Lot 000, Antananarivo', $data['address']);
        $this->assertArrayNotHasKey('nif', $data);
        $this->assertArrayNotHasKey('footerNote', $data);
        // Une seule ligne, quel que soit le nombre de lectures.
        $this->assertSame(1, Organization::query()->count());
    }

    public function test_seul_l_administrateur_modifie_le_profil(): void
    {
        foreach ([Role::Responsable, Role::Metreur, Role::Commercial, Role::Comptable, Role::Magasinier] as $role) {
            $this->actingAsRole($role);
            $this->putJson('/api/v1/organization', $this->input())->assertStatus(403);
        }
        $this->actingAsRole(Role::Client, Client::factory()->create()->id);
        $this->putJson('/api/v1/organization', $this->input())->assertStatus(403);
        $this->assertTrue(Organization::current()->is_demo);

        $this->actingAsRole(Role::Admin);
        $this->putJson('/api/v1/organization', $this->input())->assertOk();
    }

    public function test_enregistrement_remplace_le_profil_et_le_rend_reel(): void
    {
        $this->actingAsRole(Role::Admin);
        $saved = $this->putJson('/api/v1/organization', $this->input([
            'name' => '  Entreprise Test  ', 'phone' => '+261 20 11 111 11', 'email' => 'contact@test.mg', 'nif' => '1234567', 'stat' => '89012', 'footerNote' => 'Merci de votre confiance.',
        ]))->assertOk()->json('data');

        $this->assertSame('Entreprise Test', $saved['name']);
        $this->assertSame('1234567', $saved['nif']);
        $this->assertFalse($saved['isDemo']);
        $this->assertTrue(AuditEvent::query()->where('action', 'parametres.entreprise')->exists());

        // Lu par un autre profil : mêmes informations.
        $this->actingAsRole(Role::Comptable);
        $this->getJson('/api/v1/organization')->assertOk()->assertJsonPath('data.footerNote', 'Merci de votre confiance.');

        // Contenu envoyé d'un bloc : les champs facultatifs omis ou vides sont effacés.
        $this->actingAsRole(Role::Admin);
        $cleared = $this->putJson('/api/v1/organization', $this->input(['phone' => '', 'email' => null]))->assertOk()->json('data');
        $this->assertArrayNotHasKey('phone', $cleared);
        $this->assertArrayNotHasKey('email', $cleared);
        $this->assertArrayNotHasKey('nif', $cleared);
        $this->assertSame(1, Organization::query()->count());
    }

    public function test_validation_du_profil(): void
    {
        $this->actingAsRole(Role::Admin);
        $bad = [
            'name' => ['', 'x'],
            'address' => ['', 'ab'],
            'email' => ['pas-un-email'],
            'nif' => [str_repeat('1', 51)],
            'footerNote' => [str_repeat('a', 1001)],
        ];
        foreach ($bad as $field => $values) {
            foreach ($values as $value) {
                $this->putJson('/api/v1/organization', $this->input([$field => $value]))->assertStatus(422)->assertJsonValidationErrors($field);
            }
        }
        $this->assertTrue(Organization::current()->is_demo);
    }

    public function test_le_profil_ne_se_supprime_pas(): void
    {
        $this->assertFalse(Organization::current()->delete());
        $this->assertSame(1, Organization::query()->count());
    }

    public function test_le_logo_est_controle_conserve_puis_retire(): void
    {
        $this->actingAsRole(Role::Admin);
        $png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

        $this->putJson('/api/v1/organization', $this->input(['logo' => $png]))->assertOk()->assertJsonPath('data.logo', $png);
        // Champ absent : le logo est conservé.
        $this->putJson('/api/v1/organization', $this->input())->assertOk()->assertJsonPath('data.logo', $png);

        foreach (['data:image/png;base64,'.base64_encode('<?php'), 'data:image/svg+xml;base64,PHN2Zy8+', 'https://exemple.mg/logo.png', str_replace('image/png', 'image/jpeg', $png)] as $bad) {
            $this->putJson('/api/v1/organization', $this->input(['logo' => $bad]))->assertStatus(422)->assertJsonValidationErrors('logo');
        }

        $data = $this->putJson('/api/v1/organization', $this->input(['logo' => null]))->assertOk()->json('data');
        $this->assertArrayNotHasKey('logo', $data);
    }

    public function test_les_modalites_de_reglement_sont_enregistrees(): void
    {
        $this->actingAsRole(Role::Admin);
        $text = "MVola 034 00 000 00\nChèque à l'ordre de l'entreprise";

        $this->putJson('/api/v1/organization', $this->input(['paymentInstructions' => $text]))
            ->assertOk()->assertJsonPath('data.paymentInstructions', $text);
    }
}
