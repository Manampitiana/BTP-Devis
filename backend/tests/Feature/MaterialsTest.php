<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Enums\Role;
use App\Models\AuditEvent;
use App\Models\Material;
use App\Models\MaterialPrice;
use App\Models\Supplier;
use App\Support\LocalDate;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\Concerns\CreatesUsers;
use Tests\TestCase;

final class MaterialsTest extends TestCase
{
    use CreatesUsers;
    use RefreshDatabase;

    /**
     * @param  array<string, mixed>  $override
     * @return array<string, mixed>
     */
    private function payload(array $override = []): array
    {
        return array_merge([
            'name' => 'Sable de rivière', 'category' => 'Granulats', 'specification' => null, 'brand' => null,
            'purchaseUnit' => 'm3', 'useUnit' => 'm3', 'conversions' => [],
        ], $override);
    }

    /** @return array<string, mixed> */
    private function cement(): array
    {
        return $this->payload([
            'name' => 'Ciment CPJ 42,5', 'category' => 'Liants', 'specification' => 'Sac de 50 kg', 'brand' => 'Marque démo',
            'purchaseUnit' => 'sac', 'useUnit' => 'kg', 'conversions' => [['from' => 'sac', 'to' => 'kg', 'factor' => 50]],
        ]);
    }

    /**
     * @param  array<string, mixed>  $override
     * @return array<string, mixed>
     */
    private function pricePayload(array $override = []): array
    {
        return array_merge([
            'price' => 32000, 'effectiveDate' => '2026-11-02', 'region' => 'Antananarivo', 'source' => 'facture',
        ], $override);
    }

    private function price(Material $material, int $amount, string $date, ?Supplier $supplier = null): MaterialPrice
    {
        return MaterialPrice::unguarded(fn (): MaterialPrice => MaterialPrice::query()->create([
            'material_id' => $material->id, 'price' => $amount, 'effective_date' => $date,
            'supplier_id' => $supplier?->id, 'supplier_name' => $supplier?->name, 'region' => 'Antananarivo',
            'source' => 'facture', 'recorded_by_name' => 'Quelqu’un', 'recorded_at' => now(),
        ]));
    }

    // ---------------------------------------------------------------- Droits

    public function test_un_visiteur_non_connecte_est_refuse(): void
    {
        $this->getJson('/api/v1/materials')->assertStatus(401);
        $this->postJson('/api/v1/materials', $this->payload())->assertStatus(401);
    }

    public function test_tous_les_profils_du_catalogue_consultent_sauf_le_client(): void
    {
        $material = Material::factory()->create();

        foreach ([Role::Admin, Role::Responsable, Role::Metreur, Role::Commercial, Role::Comptable, Role::Magasinier] as $role) {
            $this->actingAsRole($role);
            $this->getJson('/api/v1/materials')->assertOk()->assertJsonCount(1, 'data');
            $this->getJson("/api/v1/materials/{$material->id}")->assertOk();
        }
        $this->actingAsRole(Role::Client);
        $this->getJson('/api/v1/materials')->assertStatus(403);
        $this->getJson("/api/v1/materials/{$material->id}")->assertStatus(403);
    }

    public function test_seuls_admin_et_responsable_creent_un_materiau(): void
    {
        foreach ([Role::Admin, Role::Responsable] as $role) {
            $this->actingAsRole($role);
            $this->postJson('/api/v1/materials', $this->payload())->assertCreated();
        }
        foreach ([Role::Magasinier, Role::Metreur, Role::Commercial, Role::Comptable, Role::Client] as $role) {
            $this->actingAsRole($role);
            $this->postJson('/api/v1/materials', $this->payload())->assertStatus(403);
        }
        $this->assertSame(2, Material::query()->count());
    }

    public function test_le_refus_precede_la_validation(): void
    {
        $this->actingAsRole(Role::Magasinier);

        $this->postJson('/api/v1/materials', [])->assertStatus(403);
    }

    // ------------------------------------------------------------- Création

    public function test_la_reference_est_attribuee_par_le_serveur_dans_l_ordre(): void
    {
        $this->actingAsRole(Role::Responsable);

        $this->postJson('/api/v1/materials', $this->payload())->assertCreated()->assertJsonPath('data.reference', 'MAT-001');
        $this->postJson('/api/v1/materials', $this->payload(['reference' => 'MAT-999']))->assertCreated()->assertJsonPath('data.reference', 'MAT-002');
    }

    public function test_la_numerotation_reprend_apres_le_dernier_numero_connu_et_un_echec_ne_consomme_rien(): void
    {
        $this->actingAsRole(Role::Responsable);
        DB::table('counters')->insert(['name' => 'materials', 'value' => 41]);

        $this->postJson('/api/v1/materials', $this->payload(['name' => 'A']))->assertStatus(422);
        $this->postJson('/api/v1/materials', $this->payload())->assertCreated()->assertJsonPath('data.reference', 'MAT-042');
    }

    public function test_forme_de_la_reponse(): void
    {
        $this->actingAsRole(Role::Responsable);

        $this->postJson('/api/v1/materials', $this->cement())
            ->assertCreated()
            ->assertJsonPath('data.name', 'Ciment CPJ 42,5')
            ->assertJsonPath('data.category', 'Liants')
            ->assertJsonPath('data.purchaseUnit', 'sac')
            ->assertJsonPath('data.useUnit', 'kg')
            ->assertJsonPath('data.conversions.0.factor', 50)
            ->assertJsonPath('data.status', 'actif')
            ->assertJsonPath('data.isDemo', false)
            ->assertJsonPath('data.createdAt', LocalDate::today());

        $this->postJson('/api/v1/materials', $this->payload())
            ->assertCreated()
            ->assertJsonMissingPath('data.specification')
            ->assertJsonMissingPath('data.brand')
            ->assertJsonPath('data.conversions', []);
    }

    public function test_une_requete_ne_peut_forcer_ni_reference_ni_statut_ni_demo(): void
    {
        $this->actingAsRole(Role::Responsable);

        $response = $this->postJson('/api/v1/materials', $this->payload(['reference' => 'MAT-999', 'status' => 'archive', 'isDemo' => true, 'id' => 'force-id']))->assertCreated();

        $response->assertJsonPath('data.status', 'actif')->assertJsonPath('data.isDemo', false);
        $this->assertNotSame('MAT-999', $response->json('data.reference'));
        $this->assertNotSame('force-id', $response->json('data.id'));
    }

    public function test_validation_des_champs_et_des_unites(): void
    {
        $this->actingAsRole(Role::Responsable);

        $this->postJson('/api/v1/materials', $this->payload(['name' => 'A', 'category' => 'Inconnue', 'purchaseUnit' => 'h', 'useUnit' => 'forfait']))
            ->assertStatus(422)->assertJsonValidationErrors(['name', 'category', 'purchaseUnit', 'useUnit']);
        $this->postJson('/api/v1/materials', ['name' => 'Sans le reste'])->assertStatus(422)->assertJsonValidationErrors(['category', 'purchaseUnit', 'useUnit', 'conversions']);
        $this->postJson('/api/v1/materials', $this->payload(['name' => str_repeat('x', 191)]))->assertStatus(422)->assertJsonValidationErrors(['name']);
    }

    public function test_les_categories_avec_accents_sont_acceptees(): void
    {
        $this->actingAsRole(Role::Responsable);

        foreach (['Maçonnerie', 'Électricité', 'Revêtements'] as $category) {
            $this->postJson('/api/v1/materials', $this->payload(['category' => $category]))->assertCreated()->assertJsonPath('data.category', $category);
        }
    }

    // ---------------------------------------------------------- Conversions

    public function test_sans_conversion_universelle_le_facteur_du_produit_est_obligatoire(): void
    {
        $this->actingAsRole(Role::Responsable);

        $this->postJson('/api/v1/materials', $this->payload(['purchaseUnit' => 'sac', 'useUnit' => 'kg', 'conversions' => []]))
            ->assertStatus(422)->assertJsonValidationErrors(['conversions'])->assertJsonPath('message', 'Indiquez le facteur de conversion');
        $this->postJson('/api/v1/materials', $this->payload(['purchaseUnit' => 'u', 'useUnit' => 'm', 'conversions' => []]))
            ->assertStatus(422)->assertJsonValidationErrors(['conversions']);
        $this->postJson('/api/v1/materials', $this->cement())->assertCreated();
    }

    public function test_les_conversions_universelles_et_l_identite_n_exigent_rien(): void
    {
        $this->actingAsRole(Role::Responsable);

        foreach ([['t', 'kg'], ['kg', 't'], ['m3', 'L'], ['L', 'm3'], ['u', 'u'], ['sac', 'sac']] as [$purchase, $use]) {
            $this->postJson('/api/v1/materials', $this->payload(['purchaseUnit' => $purchase, 'useUnit' => $use]))->assertCreated();
        }
    }

    public function test_la_conversion_doit_etre_celle_de_l_achat_vers_l_usage(): void
    {
        $this->actingAsRole(Role::Responsable);

        // Le facteur est donné dans le mauvais sens : la conversion attendue (sac → kg) manque.
        $this->postJson('/api/v1/materials', $this->payload([
            'purchaseUnit' => 'sac', 'useUnit' => 'kg', 'conversions' => [['from' => 'kg', 'to' => 'sac', 'factor' => 0.02]],
        ]))->assertStatus(422)->assertJsonValidationErrors(['conversions']);
    }

    public function test_facteur_invalide_unites_identiques_et_doublons_refuses(): void
    {
        $this->actingAsRole(Role::Responsable);
        $conv = static fn (array $c): array => ['purchaseUnit' => 'sac', 'useUnit' => 'kg', 'conversions' => [$c]];

        foreach ([0, -5, 'abc', 1000001] as $bad) {
            $this->postJson('/api/v1/materials', $this->payload($conv(['from' => 'sac', 'to' => 'kg', 'factor' => $bad])))
                ->assertStatus(422)->assertJsonValidationErrors(['conversions.0.factor']);
        }
        $this->postJson('/api/v1/materials', $this->payload(['purchaseUnit' => 'sac', 'useUnit' => 'kg', 'conversions' => [['from' => 'kg', 'to' => 'kg', 'factor' => 1]]]))
            ->assertStatus(422)->assertJsonValidationErrors(['conversions.0.to']);
        $this->postJson('/api/v1/materials', $this->payload(['purchaseUnit' => 'sac', 'useUnit' => 'kg', 'conversions' => [
            ['from' => 'sac', 'to' => 'kg', 'factor' => 50], ['from' => 'sac', 'to' => 'kg', 'factor' => 40],
        ]]))->assertStatus(422)->assertJsonValidationErrors(['conversions']);
        $this->postJson('/api/v1/materials', $this->payload($conv(['from' => 'sac', 'to' => 'inconnue', 'factor' => 50])))
            ->assertStatus(422)->assertJsonValidationErrors(['conversions.0.to']);
        $this->assertDatabaseCount('materials', 0);
    }

    public function test_le_facteur_est_arrondi_a_six_decimales(): void
    {
        $this->actingAsRole(Role::Responsable);

        $this->postJson('/api/v1/materials', $this->payload([
            'purchaseUnit' => 'sac', 'useUnit' => 'kg', 'conversions' => [['from' => 'sac', 'to' => 'kg', 'factor' => 12.3456789]],
        ]))->assertCreated()->assertJsonPath('data.conversions.0.factor', 12.345679);
    }

    // ---------------------------------------------------------- Modification

    public function test_modification_par_le_responsable_et_le_magasinier_pas_par_les_autres(): void
    {
        $material = Material::factory()->create();

        foreach ([Role::Responsable, Role::Magasinier] as $role) {
            $this->actingAsRole($role);
            $this->putJson("/api/v1/materials/{$material->id}", $this->payload(['name' => 'Renommé par '.$role->value]))
                ->assertOk()->assertJsonPath('data.name', 'Renommé par '.$role->value);
        }
        foreach ([Role::Metreur, Role::Commercial, Role::Comptable, Role::Client] as $role) {
            $this->actingAsRole($role);
            $this->putJson("/api/v1/materials/{$material->id}", $this->payload(['name' => 'Piraté']))->assertStatus(403);
        }
        $this->assertSame('Renommé par magasinier', $material->refresh()->name);
        $this->assertDatabaseHas('audit_events', ['action' => 'materiau.modifie']);
    }

    public function test_la_modification_ne_change_ni_reference_ni_statut(): void
    {
        $this->actingAsRole(Role::Responsable);
        $material = Material::factory()->create(['reference' => 'MAT-777', 'status' => 'inactif']);

        $this->putJson("/api/v1/materials/{$material->id}", $this->payload(['reference' => 'MAT-1', 'status' => 'actif']))
            ->assertOk()->assertJsonPath('data.reference', 'MAT-777')->assertJsonPath('data.status', 'inactif');
    }

    public function test_l_unite_d_achat_est_verrouillee_des_qu_il_existe_un_prix(): void
    {
        $this->actingAsRole(Role::Responsable);
        $material = Material::factory()->create(['purchase_unit' => 'sac', 'use_unit' => 'kg', 'conversions' => [['from' => 'sac', 'to' => 'kg', 'factor' => 50]]]);

        // Sans prix : libre.
        $this->putJson("/api/v1/materials/{$material->id}", $this->payload(['purchaseUnit' => 't', 'useUnit' => 'kg']))->assertOk();
        $this->putJson("/api/v1/materials/{$material->id}", $this->cement())->assertOk();

        $this->price($material, 32000, '2026-11-02');
        $this->putJson("/api/v1/materials/{$material->id}", $this->payload(['purchaseUnit' => 't', 'useUnit' => 'kg']))
            ->assertStatus(422)
            ->assertJsonValidationErrors(['purchaseUnit']);
        $this->assertSame('sac', $material->refresh()->purchase_unit->value);

        // L'unité d'usage et le facteur peuvent se corriger : le prix d'achat reste le même.
        $this->putJson("/api/v1/materials/{$material->id}", $this->payload([
            'purchaseUnit' => 'sac', 'useUnit' => 'kg', 'conversions' => [['from' => 'sac', 'to' => 'kg', 'factor' => 25]],
        ]))->assertOk()->assertJsonPath('data.conversions.0.factor', 25);
    }

    // ----------------------------------------------------------------- Statut

    public function test_changement_de_statut_et_filtres_de_la_liste(): void
    {
        $this->actingAsRole(Role::Magasinier);
        $material = Material::factory()->create(['name' => 'Ciment']);
        Material::factory()->create(['name' => 'Sable', 'status' => 'archive']);

        $this->getJson('/api/v1/materials')->assertJsonCount(1, 'data');
        $this->getJson('/api/v1/materials?includeInactive=true')->assertJsonCount(2, 'data');

        $this->patchJson("/api/v1/materials/{$material->id}/status", ['status' => 'inactif'])
            ->assertOk()->assertJsonPath('data.status', 'inactif');
        $this->getJson('/api/v1/materials')->assertJsonCount(0, 'data');

        // Même statut : rien n'est journalisé de plus.
        $this->patchJson("/api/v1/materials/{$material->id}/status", ['status' => 'inactif'])->assertOk();
        $this->assertSame(1, AuditEvent::query()->where('action', 'materiau.statut')->count());
    }

    public function test_le_statut_demande_le_droit_de_modifier_et_une_valeur_connue(): void
    {
        $material = Material::factory()->create();

        foreach ([Role::Metreur, Role::Commercial, Role::Comptable, Role::Client] as $role) {
            $this->actingAsRole($role);
            $this->patchJson("/api/v1/materials/{$material->id}/status", ['status' => 'archive'])->assertStatus(403);
        }
        $this->assertSame('actif', $material->refresh()->status->value);

        $this->actingAsRole(Role::Responsable);
        $this->patchJson("/api/v1/materials/{$material->id}/status", ['status' => 'inconnu'])->assertStatus(422)->assertJsonValidationErrors(['status']);
        $this->patchJson("/api/v1/materials/{$material->id}/status", [])->assertStatus(422)->assertJsonValidationErrors(['status']);
    }

    // ----------------------------------------------------------------- Liste

    public function test_recherche_filtre_par_categorie_et_tri(): void
    {
        $this->actingAsRole(Role::Commercial);
        Material::factory()->create(['name' => 'Sable de rivière', 'category' => 'Granulats']);
        Material::factory()->create(['name' => 'Ciment CPJ', 'category' => 'Liants', 'specification' => 'Sac de 50 kg', 'brand' => 'Marque démo']);
        Material::factory()->create(['name' => 'Carrelage', 'category' => 'Revêtements']);

        $this->assertSame(['Carrelage', 'Ciment CPJ', 'Sable de rivière'], $this->getJson('/api/v1/materials')->json('data.*.material.name'));
        $this->getJson('/api/v1/materials?category=Liants')->assertJsonCount(1, 'data');
        $this->getJson('/api/v1/materials?category='.urlencode('Revêtements'))->assertJsonCount(1, 'data');
        $this->getJson('/api/v1/materials?search=CIMENT')->assertJsonCount(1, 'data');
        $this->getJson('/api/v1/materials?search='.urlencode('sac de 50'))->assertJsonCount(1, 'data');
        $this->getJson('/api/v1/materials?search=DEMO')->assertJsonCount(1, 'data');
        $this->getJson('/api/v1/materials?search=riviere')->assertJsonCount(1, 'data');
        $this->getJson('/api/v1/materials?search=%25')->assertJsonCount(0, 'data');
    }

    public function test_la_recherche_porte_aussi_sur_la_reference(): void
    {
        $this->actingAsRole(Role::Commercial);
        Material::factory()->create(['reference' => 'MAT-123']);
        Material::factory()->create(['reference' => 'MAT-456']);

        $this->getJson('/api/v1/materials?search=MAT-123')->assertJsonCount(1, 'data');
    }

    // ------------------------------------------------------------------ Fiche

    public function test_la_fiche_et_la_liste_renvoient_le_materiau_avec_son_historique_dans_l_ordre(): void
    {
        $this->actingAsRole(Role::Comptable);
        $supplier = Supplier::factory()->create(['name' => 'Quincaillerie A']);
        $material = Material::factory()->create();
        $this->price($material, 32000, '2026-11-02', $supplier);
        $this->price($material, 30000, '2026-07-10');
        $this->price($material, 31000, '2026-09-12', $supplier);

        $dates = $this->getJson("/api/v1/materials/{$material->id}")
            ->assertOk()
            ->assertJsonPath('data.material.id', $material->id)
            ->assertJsonCount(3, 'data.prices')
            ->json('data.prices.*.effectiveDate');
        $this->assertSame(['2026-07-10', '2026-09-12', '2026-11-02'], $dates);

        $this->getJson('/api/v1/materials')
            ->assertJsonPath('data.0.prices.2.price', 32000)
            ->assertJsonPath('data.0.prices.2.supplier', 'Quincaillerie A')
            ->assertJsonPath('data.0.prices.2.supplierId', $supplier->id);
    }

    public function test_un_materiau_sans_prix_a_une_liste_vide(): void
    {
        $this->actingAsRole(Role::Comptable);
        $material = Material::factory()->create();

        $this->getJson("/api/v1/materials/{$material->id}")->assertOk()->assertJsonPath('data.prices', []);
    }

    public function test_identifiant_inconnu_ou_mal_forme_donne_404(): void
    {
        $this->actingAsRole(Role::Admin);

        $this->getJson('/api/v1/materials/00000000-0000-4000-8000-000000000000')->assertStatus(404);
        $this->getJson('/api/v1/materials/pas-un-uuid')->assertStatus(404);
        $this->putJson('/api/v1/materials/pas-un-uuid', $this->payload())->assertStatus(404);
        $this->patchJson('/api/v1/materials/pas-un-uuid/status', ['status' => 'actif'])->assertStatus(404);
        $this->postJson('/api/v1/materials/pas-un-uuid/prices', $this->pricePayload())->assertStatus(404);
    }

    public function test_il_n_existe_aucune_route_de_suppression_et_le_modele_refuse(): void
    {
        $this->actingAsRole(Role::Admin);
        $material = Material::factory()->create();

        $this->deleteJson("/api/v1/materials/{$material->id}")->assertStatus(405);
        $this->assertFalse($material->delete());
        $this->assertDatabaseHas('materials', ['id' => $material->id]);
    }

    // ------------------------------------------------------------------- Prix

    public function test_ajout_d_un_prix_avec_tracabilite_et_nom_du_fournisseur_recopie(): void
    {
        $user = $this->actingAsRole(Role::Magasinier);
        $material = Material::factory()->create(['reference' => 'MAT-010', 'name' => 'Ciment']);
        $supplier = Supplier::factory()->create(['name' => 'Quincaillerie A']);

        $response = $this->postJson("/api/v1/materials/{$material->id}/prices", $this->pricePayload([
            'supplierId' => $supplier->id, 'supplier' => 'Nom envoyé par la requête', 'sourceNote' => 'Facture 123',
        ]))
            ->assertCreated()
            ->assertJsonPath('data.price', 32000)
            ->assertJsonPath('data.materialId', $material->id)
            ->assertJsonPath('data.effectiveDate', '2026-11-02')
            ->assertJsonPath('data.supplier', 'Quincaillerie A')
            ->assertJsonPath('data.supplierId', $supplier->id)
            ->assertJsonPath('data.region', 'Antananarivo')
            ->assertJsonPath('data.source', 'facture')
            ->assertJsonPath('data.sourceNote', 'Facture 123')
            ->assertJsonPath('data.recordedBy', $user->name)
            ->assertJsonPath('data.recordedAt', LocalDate::today());

        $this->assertDatabaseHas('material_prices', ['id' => $response->json('data.id'), 'recorded_by' => $user->id]);
        $this->assertDatabaseHas('audit_events', ['action' => 'prix.ajoute', 'target' => 'MAT-010']);
    }

    public function test_un_prix_sans_fournisseur_n_a_ni_nom_ni_identifiant(): void
    {
        $this->actingAsRole(Role::Responsable);
        $material = Material::factory()->create();

        $this->postJson("/api/v1/materials/{$material->id}/prices", $this->pricePayload(['supplier' => 'Un nom sans fiche']))
            ->assertCreated()
            ->assertJsonMissingPath('data.supplier')
            ->assertJsonMissingPath('data.supplierId')
            ->assertJsonMissingPath('data.sourceNote');
    }

    public function test_le_nom_du_fournisseur_reste_celui_de_la_saisie_meme_si_la_fiche_change(): void
    {
        $this->actingAsRole(Role::Responsable);
        $material = Material::factory()->create();
        $supplier = Supplier::factory()->create(['name' => 'Ancien nom']);

        $this->postJson("/api/v1/materials/{$material->id}/prices", $this->pricePayload(['supplierId' => $supplier->id]))->assertCreated();
        $supplier->update(['name' => 'Nouveau nom']);

        $this->getJson("/api/v1/materials/{$material->id}")->assertJsonPath('data.prices.0.supplier', 'Ancien nom');
    }

    public function test_les_prix_demandent_le_droit_de_modifier_le_catalogue(): void
    {
        $material = Material::factory()->create();

        foreach ([Role::Metreur, Role::Commercial, Role::Comptable, Role::Client] as $role) {
            $this->actingAsRole($role);
            $this->postJson("/api/v1/materials/{$material->id}/prices", $this->pricePayload())->assertStatus(403);
        }
        foreach ([Role::Admin, Role::Responsable, Role::Magasinier] as $role) {
            $this->actingAsRole($role);
            $this->postJson("/api/v1/materials/{$material->id}/prices", $this->pricePayload())->assertCreated();
        }
        $this->assertSame(3, MaterialPrice::query()->count());
    }

    public function test_validation_du_prix(): void
    {
        $this->actingAsRole(Role::Responsable);
        $material = Material::factory()->create();
        $url = "/api/v1/materials/{$material->id}/prices";

        foreach ([0, -5, 1.5, 'abc', 1000000000001] as $bad) {
            $this->postJson($url, $this->pricePayload(['price' => $bad]))->assertStatus(422)->assertJsonValidationErrors(['price']);
        }
        $this->postJson($url, $this->pricePayload(['effectiveDate' => '02/11/2026']))->assertStatus(422)->assertJsonValidationErrors(['effectiveDate']);
        $this->postJson($url, $this->pricePayload(['effectiveDate' => '1999-12-31']))->assertStatus(422)->assertJsonValidationErrors(['effectiveDate']);
        $this->postJson($url, $this->pricePayload(['region' => 'A']))->assertStatus(422)->assertJsonValidationErrors(['region']);
        $this->postJson($url, $this->pricePayload(['source' => 'rumeur']))->assertStatus(422)->assertJsonValidationErrors(['source']);
        $this->postJson($url, [])->assertStatus(422)->assertJsonValidationErrors(['price', 'effectiveDate', 'region', 'source']);
        $this->assertDatabaseCount('material_prices', 0);
    }

    public function test_un_prix_chaine_numerique_entier_est_accepte(): void
    {
        $this->actingAsRole(Role::Responsable);
        $material = Material::factory()->create();

        $this->postJson("/api/v1/materials/{$material->id}/prices", $this->pricePayload(['price' => '32000']))->assertCreated()->assertJsonPath('data.price', 32000);
    }

    public function test_le_fournisseur_doit_exister_et_etre_actif(): void
    {
        $this->actingAsRole(Role::Responsable);
        $material = Material::factory()->create();
        $inactive = Supplier::factory()->create(['active' => false]);
        $url = "/api/v1/materials/{$material->id}/prices";

        $this->postJson($url, $this->pricePayload(['supplierId' => '00000000-0000-4000-8000-000000000000']))->assertStatus(422)->assertJsonValidationErrors(['supplierId']);
        $this->postJson($url, $this->pricePayload(['supplierId' => 'pas-un-uuid']))->assertStatus(422)->assertJsonValidationErrors(['supplierId']);
        $this->postJson($url, $this->pricePayload(['supplierId' => $inactive->id]))->assertStatus(422)->assertJsonValidationErrors(['supplierId']);
    }

    public function test_un_prix_ne_se_modifie_ni_ne_se_supprime(): void
    {
        $this->actingAsRole(Role::Admin);
        $material = Material::factory()->create();
        $price = $this->price($material, 32000, '2026-11-02');

        $this->putJson("/api/v1/prices/{$price->id}", $this->pricePayload(['price' => 1]))->assertStatus(404);
        $this->deleteJson("/api/v1/prices/{$price->id}")->assertStatus(404);

        // forceFill : la modification est bien tentée (update() ignorerait le champ, non assignable).
        $this->assertFalse($price->forceFill(['price' => 1])->save());
        $this->assertFalse($price->delete());
        $this->assertDatabaseHas('material_prices', ['id' => $price->id, 'price' => 32000]);
    }

    public function test_ajouter_un_prix_conserve_l_historique(): void
    {
        $this->actingAsRole(Role::Responsable);
        $material = Material::factory()->create();
        $url = "/api/v1/materials/{$material->id}/prices";

        $this->postJson($url, $this->pricePayload(['price' => 30000, 'effectiveDate' => '2026-07-10']))->assertCreated();
        $this->postJson($url, $this->pricePayload(['price' => 32000, 'effectiveDate' => '2026-11-02']))->assertCreated();

        $this->getJson("/api/v1/materials/{$material->id}")->assertJsonCount(2, 'data.prices');
    }

    public function test_aucun_secret_n_est_journalise(): void
    {
        $this->actingAsRole(Role::Responsable);
        $material = Material::factory()->create();

        $this->postJson("/api/v1/materials/{$material->id}/prices", $this->pricePayload(['sourceNote' => 'note-confidentielle']))->assertCreated();

        foreach (AuditEvent::all() as $event) {
            $this->assertStringNotContainsString('note-confidentielle', $event->label.$event->target);
        }
    }
}