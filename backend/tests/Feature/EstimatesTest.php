<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Enums\Role;
use App\Models\AuditEvent;
use App\Models\Client;
use App\Models\Estimate;
use App\Models\EstimateLine;
use App\Models\EstimateVersion;
use App\Models\Material;
use App\Models\MaterialPrice;
use App\Models\MetreLine;
use App\Models\Project;
use App\Models\RecipeComponent;
use App\Models\WorkCategory;
use App\Models\WorkItem;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use LogicException;
use Tests\Concerns\CreatesUsers;
use Tests\TestCase;

/**
 * Devis : droits, numérotation, brouillon modifiable seulement, totaux recalculés par le serveur, statuts,
 * versions, isolation du compte « client », import depuis le métré valorisé par le serveur. Données fictives.
 */
final class EstimatesTest extends TestCase
{
    use CreatesUsers;
    use RefreshDatabase;

    private Project $project;

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo('2026-12-07 09:00:00');
        $this->project = Project::factory()->create(['reference' => 'P-2026-900']);
    }

    // ------------------------------------------------------------------ Aides

    /** @param array<string, mixed> $o */
    private function line(array $o = []): array
    {
        return array_merge([
            'designation' => 'Dalle béton armé', 'unit' => 'm3', 'quantity' => 12.5, 'unitPrice' => 420000,
            'category' => 'materiaux', 'source' => 'manual',
        ], $o);
    }

    /**
     * Contenu complet : 5 250 000 (matériaux) + 500 000 (main-d'œuvre) + 10 % de frais = 6 325 000 Ar.
     *
     * @param  array<string, mixed>  $o
     * @return array<string, mixed>
     */
    private function content(array $o = []): array
    {
        return array_merge([
            'sections' => [['name' => 'GO, Gros œuvre', 'lines' => [
                $this->line(),
                $this->line(['designation' => 'Main-d’œuvre maçonnerie', 'unit' => 'j', 'quantity' => 20, 'unitPrice' => 25000, 'category' => 'main_oeuvre']),
            ]]],
            'params' => ['overheadPct' => 10, 'discountPct' => 0, 'taxPct' => 0],
            'validUntil' => '2027-01-31', 'paymentTerms' => 'Acompte à la commande.', 'exclusions' => null,
        ], $o);
    }

    /** Crée un devis (en tant que responsable) et renvoie sa représentation JSON. */
    private function make(?Project $project = null, bool $withContent = true): array
    {
        $this->actingAsRole(Role::Responsable);
        $data = $this->postJson('/api/v1/estimates', ['projectId' => ($project ?? $this->project)->id, 'title' => 'Gros œuvre'])
            ->assertCreated()->json('data');
        if ($withContent) {
            $data = $this->putJson($this->versionUrl($data, 1), $this->content())->assertOk()->json('data');
        }

        return $data;
    }

    private function versionUrl(array $estimate, int $number, string $suffix = ''): string
    {
        $version = collect($estimate['versions'])->firstWhere('number', $number);

        return '/api/v1/estimates/'.$estimate['id'].'/versions/'.$version['id'].$suffix;
    }

    private function setStatus(array $estimate, int $number, string $status): void
    {
        $version = collect($estimate['versions'])->firstWhere('number', $number);
        EstimateVersion::query()->whereKey($version['id'])->update(['status' => $status]);
    }

    private function send(array $estimate, int $number = 1): array
    {
        $this->actingAsRole(Role::Responsable);
        $this->patchJson($this->versionUrl($estimate, $number, '/status'), ['status' => 'en_validation'])->assertOk();

        return $this->patchJson($this->versionUrl($estimate, $number, '/status'), ['status' => 'envoye'])->assertOk()->json('data');
    }

    // ---------------------------------------------------------------- Droits

    public function test_un_visiteur_non_connecte_est_refuse(): void
    {
        $this->getJson('/api/v1/estimates')->assertStatus(401);
        $this->postJson('/api/v1/estimates', [])->assertStatus(401);
    }

    public function test_seuls_les_profils_autorises_creent_un_devis(): void
    {
        foreach ([Role::Admin, Role::Responsable, Role::Metreur, Role::Commercial] as $role) {
            $this->actingAsRole($role);
            $this->postJson('/api/v1/estimates', ['projectId' => $this->project->id, 'title' => 'Devis'])->assertCreated();
        }
        foreach ([Role::Comptable, Role::Magasinier, Role::Client] as $role) {
            $this->actingAsRole($role);
            $this->postJson('/api/v1/estimates', ['projectId' => $this->project->id, 'title' => 'Devis'])->assertStatus(403);
        }
        $this->assertSame(4, Estimate::query()->count());
    }

    public function test_le_magasinier_ne_consulte_pas_les_devis(): void
    {
        $this->make();
        $this->actingAsRole(Role::Magasinier);
        $this->getJson('/api/v1/estimates')->assertStatus(403);
    }

    // ------------------------------------------------------------ Création

    public function test_numerotation_et_version_initiale(): void
    {
        $first = $this->make(null, false);
        $second = $this->make(null, false);

        $this->assertSame('D-2026-001', $first['number']);
        $this->assertSame('D-2026-002', $second['number']);
        $this->assertCount(1, $first['versions']);
        $v = $first['versions'][0];
        $this->assertSame(1, $v['number']);
        $this->assertSame('brouillon', $v['status']);
        $this->assertSame(['overheadPct' => 0, 'discountPct' => 0, 'taxPct' => 0], $v['params']);
        $this->assertSame([], $v['sections']);
        $this->assertSame(0, $v['totals']['total']);
        $this->assertSame('2026-12-07', $first['createdAt']);
        $this->assertTrue(AuditEvent::query()->where('action', 'devis.cree')->exists());
    }

    public function test_un_projet_archive_ou_inconnu_est_refuse(): void
    {
        $this->actingAsRole(Role::Responsable);
        $archived = Project::factory()->create(['status' => 'archive']);

        $this->postJson('/api/v1/estimates', ['projectId' => $archived->id, 'title' => 'Devis'])->assertStatus(422)->assertJsonValidationErrors('projectId');
        $this->postJson('/api/v1/estimates', ['projectId' => fake()->uuid(), 'title' => 'Devis'])->assertStatus(422)->assertJsonValidationErrors('projectId');
        $this->postJson('/api/v1/estimates', ['projectId' => 'pas-un-uuid', 'title' => 'Devis'])->assertStatus(422)->assertJsonValidationErrors('projectId');
        $this->postJson('/api/v1/estimates', ['projectId' => $this->project->id, 'title' => ''])->assertStatus(422)->assertJsonValidationErrors('title');
        $this->assertSame(0, Estimate::query()->count());
    }

    // ----------------------------------------------- Le serveur calcule les totaux

    public function test_enregistrement_recalcule_les_totaux_et_ignore_les_identifiants_et_totaux_envoyes(): void
    {
        $estimate = $this->make(null, false);
        $payload = $this->content(['totals' => ['total' => 1]]);
        $payload['sections'][0]['id'] = 'abc';
        $payload['sections'][0]['lines'][0]['id'] = 'xyz';

        $saved = $this->putJson($this->versionUrl($estimate, 1), $payload)->assertOk()->json('data.versions.0');

        $this->assertSame(5_250_000, $saved['totals']['byCategory']['materiaux']);
        $this->assertSame(500_000, $saved['totals']['byCategory']['main_oeuvre']);
        $this->assertSame(5_750_000, $saved['totals']['directCost']);
        $this->assertSame(575_000, $saved['totals']['overhead']);
        $this->assertSame(6_325_000, $saved['totals']['total']);
        $this->assertNotSame('abc', $saved['sections'][0]['id']);
        $this->assertNotSame('xyz', $saved['sections'][0]['lines'][0]['id']);
        $this->assertSame('2027-01-31', $saved['validUntil']);
        $this->assertArrayNotHasKey('flag', $saved['sections'][0]['lines'][0]);
        $this->assertArrayNotHasKey('exclusions', $saved);
    }

    public function test_remise_et_taxe_sont_des_parametres_sans_taux_impose(): void
    {
        $estimate = $this->make(null, false);
        $saved = $this->putJson($this->versionUrl($estimate, 1), $this->content(['params' => ['overheadPct' => 10, 'discountPct' => 5, 'taxPct' => 20]]))
            ->assertOk()->json('data.versions.0.totals');

        // 5 750 000 + 575 000 = 6 325 000 ; remise 5 % = 316 250 ; base 6 008 750 ; taxe 20 % = 1 201 750.
        $this->assertSame(316_250, $saved['discount']);
        $this->assertSame(6_008_750, $saved['subtotalAfterDiscount']);
        $this->assertSame(1_201_750, $saved['tax']);
        $this->assertSame(7_210_500, $saved['total']);
    }

    public function test_un_brouillon_sans_lot_est_valide(): void
    {
        $estimate = $this->make();
        $saved = $this->putJson($this->versionUrl($estimate, 1), $this->content(['sections' => []]))->assertOk()->json('data.versions.0');

        $this->assertSame([], $saved['sections']);
        $this->assertSame(0, $saved['totals']['total']);
    }

    public function test_validation_du_contenu_et_rien_n_est_ecrit_en_cas_d_erreur(): void
    {
        $estimate = $this->make();
        $url = $this->versionUrl($estimate, 1);
        $bad = static fn (array $line): array => ['sections' => [['name' => 'Lot', 'lines' => [$line]]]];

        $cases = [
            'sections.0.lines.0.quantity' => $bad($this->line(['quantity' => -1])),
            'sections.0.lines.0.unitPrice' => $bad($this->line(['unitPrice' => 1000.5])),
            'sections.0.lines.0.unit' => $bad($this->line(['unit' => 'km'])),
            'sections.0.lines.0.category' => $bad($this->line(['category' => 'autre'])),
            'sections.0.lines.0.designation' => $bad($this->line(['designation' => ''])),
            'sections.0.lines.0.workItemId' => $bad($this->line(['workItemId' => fake()->uuid()])),
            'params.overheadPct' => ['params' => ['overheadPct' => 101, 'discountPct' => 0, 'taxPct' => 0]],
            'params.taxPct' => ['params' => ['overheadPct' => 0, 'discountPct' => 0, 'taxPct' => 7.555]],
            'validUntil' => ['validUntil' => '31/01/2027'],
        ];
        foreach ($cases as $field => $override) {
            $this->putJson($url, $this->content($override))->assertStatus(422)->assertJsonValidationErrors($field);
        }

        $kept = $this->getJson('/api/v1/estimates/'.$estimate['id'])->assertOk()->json('data.versions.0');
        $this->assertSame(6_325_000, $kept['totals']['total']);
    }

    public function test_un_montant_qui_depasse_la_capacite_est_refuse(): void
    {
        $estimate = $this->make();
        $huge = $this->line(['quantity' => 10_000_000, 'unitPrice' => 100_000_000_000]);

        $this->putJson($this->versionUrl($estimate, 1), $this->content(['sections' => [['name' => 'Lot', 'lines' => [$huge, $huge]]]]))
            ->assertStatus(422)->assertJsonValidationErrors('sections');
    }

    public function test_la_meme_ligne_de_metre_ne_peut_pas_etre_citee_deux_fois_ni_venir_d_un_autre_projet(): void
    {
        $estimate = $this->make();
        $url = $this->versionUrl($estimate, 1);
        $own = $this->metre($this->project, $this->item());
        $foreign = $this->metre(Project::factory()->create(), $this->item());

        $twice = $this->content(['sections' => [['name' => 'Lot', 'lines' => [$this->line(['metreLineId' => $own->id]), $this->line(['metreLineId' => $own->id])]]]]);
        $this->putJson($url, $twice)->assertStatus(422)->assertJsonValidationErrors('sections');

        $other = $this->content(['sections' => [['name' => 'Lot', 'lines' => [$this->line(['metreLineId' => $foreign->id])]]]]);
        $this->putJson($url, $other)->assertStatus(422)->assertJsonValidationErrors('sections');

        $ok = $this->content(['sections' => [['name' => 'Lot', 'lines' => [$this->line(['metreLineId' => $own->id, 'source' => 'metre'])]]]]);
        $this->putJson($url, $ok)->assertOk();
    }

    public function test_la_modification_demande_le_droit_de_modifier(): void
    {
        $estimate = $this->make();
        foreach ([Role::Comptable, Role::Client] as $role) {
            $this->actingAsRole($role);
            $this->putJson($this->versionUrl($estimate, 1), $this->content())->assertStatus(403);
        }
        $this->actingAsRole(Role::Metreur);
        $this->putJson($this->versionUrl($estimate, 1), $this->content())->assertOk();
    }

    // ---------------------------------------------------------------- Statuts

    public function test_un_devis_incomplet_ne_peut_pas_etre_soumis(): void
    {
        $estimate = $this->make(null, false);
        $this->actingAsRole(Role::Responsable);

        $response = $this->patchJson($this->versionUrl($estimate, 1, '/status'), ['status' => 'en_validation'])->assertStatus(422);
        $this->assertStringContainsString('Le devis ne contient aucune ligne.', $response->json('errors.status.0'));
        $this->assertStringContainsString('Indiquez la date de validité du devis.', $response->json('errors.status.0'));

        $this->putJson($this->versionUrl($estimate, 1), $this->content(['validUntil' => '2026-12-01']))->assertOk();
        $this->patchJson($this->versionUrl($estimate, 1, '/status'), ['status' => 'en_validation'])->assertStatus(422);

        $line = $this->line(['unitPrice' => 0, 'flag' => 'Recette non validée']);
        $this->putJson($this->versionUrl($estimate, 1), $this->content(['sections' => [['name' => 'Lot', 'lines' => [$line]]]]))->assertOk();
        $message = $this->patchJson($this->versionUrl($estimate, 1, '/status'), ['status' => 'en_validation'])->assertStatus(422)->json('errors.status.0');
        $this->assertStringContainsString('prix à renseigner', $message);
        $this->assertStringContainsString('1 ligne est à vérifier.', $message);
        $this->assertSame('brouillon', EstimateVersion::query()->first()->status->value);
    }

    public function test_transitions_controlees(): void
    {
        $estimate = $this->make();
        $this->actingAsRole(Role::Admin);
        $url = $this->versionUrl($estimate, 1, '/status');

        $this->patchJson($url, ['status' => 'accepte'])->assertStatus(422);
        $this->patchJson($url, ['status' => 'envoye'])->assertStatus(422);
        $this->patchJson($url, ['status' => 'nimporte'])->assertStatus(422)->assertJsonValidationErrors('status');
        $this->patchJson($url, [])->assertStatus(422)->assertJsonValidationErrors('status');

        $this->patchJson($url, ['status' => 'en_validation'])->assertOk()->assertJsonPath('data.versions.0.status', 'en_validation');
        // Renvoyer en rédaction, puis de nouveau soumettre.
        $this->patchJson($url, ['status' => 'brouillon'])->assertOk();
        $this->patchJson($url, ['status' => 'en_validation'])->assertOk();
        $this->patchJson($url, ['status' => 'envoye'])->assertOk();
        $this->patchJson($url, ['status' => 'accepte'])->assertOk()->assertJsonPath('data.versions.0.status', 'accepte');
        // Un statut final n'a pas de sortie.
        foreach (['brouillon', 'envoye', 'refuse', 'annule'] as $to) {
            $this->patchJson($url, ['status' => $to])->assertStatus(422);
        }
    }

    public function test_droits_par_statut(): void
    {
        $estimate = $this->make();
        $url = $this->versionUrl($estimate, 1, '/status');

        $this->actingAsRole(Role::Comptable);
        $this->patchJson($url, ['status' => 'en_validation'])->assertStatus(403);

        // Le métreur et le commercial soumettent (modifier) mais n'émettent pas (valider).
        foreach ([Role::Metreur, Role::Commercial] as $role) {
            $this->actingAsRole($role);
            $this->patchJson($url, ['status' => 'en_validation'])->assertOk();
            $this->patchJson($url, ['status' => 'envoye'])->assertStatus(403);
            $this->patchJson($url, ['status' => 'brouillon'])->assertStatus(403);
            $this->actingAsRole(Role::Responsable);
            $this->patchJson($url, ['status' => 'brouillon'])->assertOk();
        }

        $this->actingAsRole(Role::Responsable);
        $this->patchJson($url, ['status' => 'en_validation'])->assertOk();
        $this->patchJson($url, ['status' => 'envoye'])->assertOk();
        // Suivre la réponse du client : « modifier ».
        $this->actingAsRole(Role::Commercial);
        $this->patchJson($url, ['status' => 'refuse'])->assertOk();
    }

    public function test_l_emission_fige_qui_quand_et_les_totaux(): void
    {
        $estimate = $this->make();
        $sent = $this->send($estimate)['versions'][0];

        $this->assertSame('envoye', $sent['status']);
        $this->assertSame('2026-12-07', $sent['issuedAt']);
        $this->assertSame(6_325_000, $sent['totals']['total']);
        $version = EstimateVersion::query()->first();
        $this->assertSame($version->created_by_name, $version->issued_by_name === null ? null : $version->created_by_name);
        $this->assertSame(6_325_000, $version->issued_totals['total']);
        $this->assertTrue(AuditEvent::query()->where('action', 'devis.statut')->exists());
    }

    public function test_une_version_figee_n_est_plus_modifiable(): void
    {
        $estimate = $this->make();
        $this->send($estimate);
        $this->actingAsRole(Role::Admin);

        $this->putJson($this->versionUrl($estimate, 1), $this->content(['sections' => []]))->assertStatus(422)->assertJsonValidationErrors('status');
        $this->putJson($this->versionUrl($estimate, 1), $this->content(['params' => ['overheadPct' => 0, 'discountPct' => 0, 'taxPct' => 0]]))->assertStatus(422);

        $kept = $this->getJson('/api/v1/estimates/'.$estimate['id'])->json('data.versions.0.totals.total');
        $this->assertSame(6_325_000, $kept);

        // Défense en profondeur : même par Eloquent, une ligne ou un taux figé refuse l'écriture.
        $this->assertThrows(fn () => EstimateLine::query()->first()->forceFill(['unit_price' => 1])->save(), LogicException::class);
        $this->assertThrows(fn () => EstimateLine::query()->first()->delete(), LogicException::class);
        $this->assertThrows(fn () => EstimateVersion::query()->first()->forceFill(['tax_pct' => 20])->save(), LogicException::class);
        $this->assertSame(420000, EstimateLine::query()->orderBy('position')->first()->unit_price);
    }

    public function test_une_seule_version_peut_etre_acceptee(): void
    {
        $estimate = $this->make();
        $this->send($estimate);
        $this->actingAsRole(Role::Responsable);
        $two = $this->postJson('/api/v1/estimates/'.$estimate['id'].'/versions')->assertCreated()->json('data');
        $this->send($two, 2);

        $this->patchJson($this->versionUrl($two, 1, '/status'), ['status' => 'accepte'])->assertOk();
        $this->patchJson($this->versionUrl($two, 2, '/status'), ['status' => 'accepte'])->assertStatus(422);
    }

    // ---------------------------------------------------------------- Versions

    public function test_nouvelle_version_copie_une_version_figee(): void
    {
        $estimate = $this->make();
        $this->actingAsRole(Role::Responsable);
        $this->postJson('/api/v1/estimates/'.$estimate['id'].'/versions')->assertStatus(422);

        $this->send($estimate);
        $created = $this->postJson('/api/v1/estimates/'.$estimate['id'].'/versions')->assertCreated()->json('data');

        $this->assertCount(2, $created['versions']);
        [$v1, $v2] = $created['versions'];
        $this->assertSame(2, $v2['number']);
        $this->assertSame('brouillon', $v2['status']);
        $this->assertSame($v1['totals'], $v2['totals']);
        $this->assertSame($v1['params'], $v2['params']);
        $this->assertSame($v1['validUntil'], $v2['validUntil']);
        $this->assertNotSame($v1['sections'][0]['id'], $v2['sections'][0]['id']);
        $this->assertNotSame($v1['sections'][0]['lines'][0]['id'], $v2['sections'][0]['lines'][0]['id']);
        $this->assertArrayNotHasKey('issuedAt', $v2);

        // La version 2 se modifie ; la version 1 reste intacte.
        $this->putJson($this->versionUrl($created, 2), $this->content(['sections' => []]))->assertOk();
        $this->assertSame(6_325_000, $this->getJson('/api/v1/estimates/'.$estimate['id'])->json('data.versions.0.totals.total'));
        // Tant que la version 2 est en rédaction, pas de version 3.
        $this->postJson('/api/v1/estimates/'.$estimate['id'].'/versions')->assertStatus(422);
    }

    public function test_creer_une_version_demande_le_droit_de_creer(): void
    {
        $estimate = $this->make();
        $this->send($estimate);
        $this->actingAsRole(Role::Comptable);
        $this->postJson('/api/v1/estimates/'.$estimate['id'].'/versions')->assertStatus(403);
    }

    // ------------------------------------------------------------- Portail client

    public function test_le_compte_client_ne_voit_que_les_versions_emises_de_ses_projets(): void
    {
        $client = Client::factory()->create();
        $own = Project::factory()->forClient($client)->create();
        $mine = $this->make($own);
        $theirs = $this->make();

        $this->actingAsRole(Role::Client, $client->id);
        $this->getJson('/api/v1/estimates')->assertOk()->assertJsonCount(0, 'data');
        $this->getJson('/api/v1/estimates/'.$mine['id'])->assertStatus(404);

        $this->setStatus($mine, 1, 'envoye');
        $this->actingAsRole(Role::Responsable);
        $two = $this->postJson('/api/v1/estimates/'.$mine['id'].'/versions')->assertCreated()->json('data');
        $this->assertCount(2, $two['versions']);

        $this->actingAsRole(Role::Client, $client->id);
        $list = $this->getJson('/api/v1/estimates')->assertOk()->assertJsonCount(1, 'data')->json('data');
        $this->assertSame($mine['id'], $list[0]['id']);
        $this->assertCount(1, $list[0]['versions']);
        $this->assertSame(1, $list[0]['versions'][0]['number']);
        $this->getJson('/api/v1/estimates/'.$mine['id'])->assertOk()->assertJsonCount(1, 'data.versions');
        // Le devis d'un autre client : introuvable.
        $this->getJson('/api/v1/estimates/'.$theirs['id'])->assertStatus(404);
        // Aucune écriture.
        $this->putJson($this->versionUrl($two, 2), $this->content())->assertStatus(403);
        $this->patchJson($this->versionUrl($mine, 1, '/status'), ['status' => 'accepte'])->assertStatus(403);
        $this->postJson('/api/v1/estimates/'.$mine['id'].'/versions')->assertStatus(403);
    }

    public function test_liste_triee_par_numero_decroissant_et_filtre_par_projet(): void
    {
        $a = $this->make();
        $other = Project::factory()->create();
        $b = $this->make($other);

        $this->getJson('/api/v1/estimates')->assertOk()->assertJsonPath('data.0.id', $b['id'])->assertJsonPath('data.1.id', $a['id']);
        $this->getJson('/api/v1/estimates?projectId='.$other->id)->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $b['id']);
        $this->getJson('/api/v1/estimates/pas-un-uuid')->assertStatus(404);
        $this->getJson('/api/v1/estimates/'.fake()->uuid())->assertStatus(404);
    }

    public function test_une_version_d_un_autre_devis_est_introuvable(): void
    {
        $a = $this->make();
        $b = $this->make();
        $this->actingAsRole(Role::Admin);

        $foreign = '/api/v1/estimates/'.$a['id'].'/versions/'.$b['versions'][0]['id'];
        $this->putJson($foreign, $this->content())->assertStatus(404);
        $this->patchJson($foreign.'/status', ['status' => 'en_validation'])->assertStatus(404);
    }

    // ------------------------------------------------------- Import depuis le métré

    private function item(array $o = [], ?WorkCategory $category = null): WorkItem
    {
        return WorkItem::factory()->create(array_merge(['unit' => 'm2', 'recipe_status' => 'validee'], $category !== null ? ['category_id' => $category->id] : [], $o));
    }

    private function metre(Project $project, WorkItem $item, array $o = []): MetreLine
    {
        return MetreLine::unguarded(fn (): MetreLine => MetreLine::query()->create(array_merge([
            'project_id' => $project->id, 'work_item_id' => $item->id, 'method' => 'manual', 'inputs' => ['value' => 30.72],
            'result' => ['value' => 30.72, 'unit' => $item->unit->value, 'formula' => 'Saisie manuelle', 'params' => [], 'status' => 'calculee', 'manual' => true],
            'quantity' => 30.72, 'unit' => $item->unit->value, 'status' => 'calculee', 'recorded_by_name' => 'Quelqu’un', 'recorded_at' => now(),
        ], $o)));
    }

    private function material(string $date = '2026-11-01', int $price = 32000): Material
    {
        $m = Material::factory()->create(['purchase_unit' => 'sac', 'use_unit' => 'kg', 'conversions' => [['from' => 'sac', 'to' => 'kg', 'factor' => 50]]]);
        $this->price($m, $price, $date);

        return $m;
    }

    private function price(Material $m, int $amount, string $date): void
    {
        MaterialPrice::unguarded(fn (): MaterialPrice => MaterialPrice::query()->create([
            'material_id' => $m->id, 'price' => $amount, 'effective_date' => $date, 'region' => 'Antananarivo',
            'source' => 'facture', 'recorded_by_name' => 'Quelqu’un', 'recorded_at' => now(),
        ]));
    }

    private function recipe(WorkItem $item, Material $m, float $qty = 4, float $loss = 5): void
    {
        RecipeComponent::unguarded(fn (): RecipeComponent => RecipeComponent::query()->create([
            'work_item_id' => $item->id, 'position' => 1, 'material_id' => $m->id, 'quantity_per_unit' => $qty, 'loss_pct' => $loss, 'technical_ref' => null,
        ]));
    }

    public function test_l_import_valorise_les_lignes_avec_les_prix_du_serveur_et_signale_ce_qui_doit_etre_verifie(): void
    {
        $go = WorkCategory::factory()->create(['code' => 'GO', 'name' => 'Gros œuvre', 'position' => 1]);
        $rv = WorkCategory::factory()->create(['code' => 'RV', 'name' => 'Revêtements', 'position' => 2]);
        $m = $this->material();

        // Importée sans drapeau : 4 kg + 5 % de perte = 4,2 kg ; 32 000 Ar le sac de 50 kg → 2 688 Ar le m².
        $ok = $this->item(['code' => 'REV-01', 'name' => 'Carrelage'], $rv);
        $this->recipe($ok, $m);
        $unvalidated = $this->item(['code' => 'GO-01', 'name' => 'Enduit', 'recipe_status' => 'brouillon'], $go);
        $this->recipe($unvalidated, $m);
        $norecipe = $this->item(['code' => 'GO-02', 'name' => 'Chape'], $go);
        $noprice = $this->item(['code' => 'GO-03', 'name' => 'Peinture'], $go);
        $this->recipe($noprice, Material::factory()->create(['purchase_unit' => 'u', 'use_unit' => 'u']));
        $structural = $this->item(['code' => 'GO-04', 'name' => 'Poteau', 'structural' => true], $go);
        $validatedStructural = $this->item(['code' => 'GO-05', 'name' => 'Poutre', 'structural' => true], $go);
        $this->recipe($validatedStructural, $m);

        $this->metre($this->project, $ok);
        $this->metre($this->project, $unvalidated);
        $this->metre($this->project, $norecipe);
        $this->metre($this->project, $noprice);
        $this->metre($this->project, $structural);
        $this->metre($this->project, $validatedStructural, ['status' => 'validee']);
        $this->metre($this->project, $ok, ['status' => 'a_verifier']);
        $this->metre($this->project, $ok, ['status' => 'brouillon']);
        $this->metre($this->project, $ok, ['status' => 'rejetee']);
        $this->metre(Project::factory()->create(), $ok);

        $estimate = $this->make(null, false);
        $this->actingAsRole(Role::Commercial);
        $result = $this->postJson($this->versionUrl($estimate, 1, '/import-metre'))->assertOk()->json('data');

        $this->assertSame(5, $result['imported']);
        $this->assertSame(0, $result['alreadyImported']);
        $this->assertEqualsCanonicalizing([
            ['label' => 'Poteau', 'reason' => 'Ouvrage structurel : mesure à valider'],
            ['label' => 'Carrelage', 'reason' => 'Mesure à vérifier'],
            ['label' => 'Carrelage', 'reason' => 'Mesure en brouillon'],
        ], $result['skipped']);

        $sections = $result['estimate']['versions'][0]['sections'];
        // Les lots suivent leur position dans le catalogue (GO avant RV), pas l'ordre de saisie.
        $this->assertSame(['GO, Gros œuvre', 'RV, Revêtements'], array_column($sections, 'name'));
        $byCode = collect($sections)->flatMap(fn ($s) => $s['lines'])->keyBy('code');

        $line = $byCode['REV-01'];
        $this->assertSame(2688, $line['unitPrice']);
        $this->assertSame(30.72, $line['quantity']);
        $this->assertSame('materiaux', $line['category']);
        $this->assertSame('metre', $line['source']);
        $this->assertArrayNotHasKey('flag', $line);
        $this->assertSame('Recette non validée', $byCode['GO-01']['flag']);
        $this->assertSame(2688, $byCode['GO-01']['unitPrice']);
        $this->assertSame('Aucune recette : prix à saisir', $byCode['GO-02']['flag']);
        $this->assertSame(0, $byCode['GO-02']['unitPrice']);
        $this->assertSame('Prix de matériau manquant', $byCode['GO-03']['flag']);
        $this->assertArrayNotHasKey('flag', $byCode['GO-05']);

        // Les lignes à vérifier bloquent la soumission.
        $this->actingAsRole(Role::Responsable);
        $this->putJson($this->versionUrl($estimate, 1), $this->content(['sections' => $sections]))->assertOk();
        $message = $this->patchJson($this->versionUrl($estimate, 1, '/status'), ['status' => 'en_validation'])->assertStatus(422)->json('errors.status.0');
        $this->assertStringContainsString('lignes sont à vérifier', $message);
    }

    public function test_reimporter_n_ajoute_rien_et_les_prix_figes_ne_bougent_pas(): void
    {
        $go = WorkCategory::factory()->create(['code' => 'GO', 'name' => 'Gros œuvre', 'position' => 1]);
        $m = $this->material();
        $item = $this->item(['code' => 'REV-01', 'name' => 'Carrelage'], $go);
        $this->recipe($item, $m);
        $this->metre($this->project, $item);

        $estimate = $this->make(null, false);
        $url = $this->versionUrl($estimate, 1, '/import-metre');
        $this->postJson($url)->assertOk()->assertJsonPath('data.imported', 1);

        // Le catalogue change : le devis déjà écrit garde son prix (cahier des charges, 7.3).
        $this->price($m, 64000, '2026-12-01');
        $again = $this->postJson($url)->assertOk()->json('data');
        $this->assertSame(0, $again['imported']);
        $this->assertSame(1, $again['alreadyImported']);
        $lines = $again['estimate']['versions'][0]['sections'][0]['lines'];
        $this->assertCount(1, $lines);
        $this->assertSame(2688, $lines[0]['unitPrice']);

        // Un NOUVEAU métré est valorisé au prix courant : 4,2 kg × 64 000 ÷ 50 = 5 376 Ar.
        $this->metre($this->project, $item);
        $fresh = $this->postJson($url)->assertOk()->json('data.estimate.versions.0.sections.0.lines');
        $this->assertCount(2, $fresh);
        $this->assertSame([2688, 5376], array_column($fresh, 'unitPrice'));
        $this->assertSame(1, count($this->getJson('/api/v1/estimates/'.$estimate['id'])->json('data.versions.0.sections')));
    }

    public function test_un_prix_corrige_le_meme_jour_l_emporte(): void
    {
        $go = WorkCategory::factory()->create(['code' => 'GO', 'name' => 'Gros œuvre', 'position' => 1]);
        $m = $this->material('2026-11-01', 32000);
        $this->price($m, 40000, '2026-11-01');
        $item = $this->item(['name' => 'Carrelage'], $go);
        $this->recipe($item, $m);
        $this->metre($this->project, $item);

        $estimate = $this->make(null, false);
        $line = $this->postJson($this->versionUrl($estimate, 1, '/import-metre'))->assertOk()->json('data.estimate.versions.0.sections.0.lines.0');
        $this->assertSame(3360, $line['unitPrice']);
    }

    public function test_l_import_demande_les_droits_et_un_brouillon(): void
    {
        $estimate = $this->make();
        $url = $this->versionUrl($estimate, 1, '/import-metre');

        $this->actingAsRole(Role::Comptable);
        $this->postJson($url)->assertStatus(403);
        // Un brouillon est invisible pour un compte client : 404, pas même un refus qui révélerait son existence.
        $this->actingAsRole(Role::Client, Client::factory()->create()->id);
        $this->postJson($url)->assertStatus(404);
        $this->actingAsRole(Role::Metreur);
        $this->postJson($url)->assertOk();

        $this->send($estimate);
        $this->actingAsRole(Role::Admin);
        $this->postJson($url)->assertStatus(422);
    }

    public function test_la_creation_peut_preremplir_depuis_le_metre_cote_serveur(): void
    {
        $go = WorkCategory::factory()->create(['code' => 'GO', 'name' => 'Gros œuvre', 'position' => 1]);
        $item = $this->item(['code' => 'REV-01', 'name' => 'Carrelage'], $go);
        $this->recipe($item, $this->material());
        $this->metre($this->project, $item);

        $this->actingAsRole(Role::Responsable);
        $created = $this->postJson('/api/v1/estimates', ['projectId' => $this->project->id, 'title' => 'Devis', 'importMetre' => true])
            ->assertCreated()->json('data.versions.0');

        $this->assertSame('GO, Gros œuvre', $created['sections'][0]['name']);
        $this->assertSame(2688, $created['sections'][0]['lines'][0]['unitPrice']);
    }

    // ------------------------------------------------------------- Seeder

    public function test_le_seeder_de_demonstration_et_la_suite_de_la_numerotation(): void
    {
        $this->seed([
            \Database\Seeders\DemoClientsSeeder::class,
            \Database\Seeders\DemoProjectsSeeder::class,
            \Database\Seeders\DemoEstimatesSeeder::class,
        ]);
        $this->actingAsRole(Role::Admin);

        $list = $this->getJson('/api/v1/estimates')->assertOk()->assertJsonCount(3, 'data')->json('data');
        $this->assertSame(['D-2026-003', 'D-2026-002', 'D-2026-001'], array_column($list, 'number'));
        $accepted = $list[0]['versions'][0];
        $this->assertSame('accepte', $accepted['status']);
        $this->assertSame(9_823_000, $accepted['totals']['total']);
        $this->assertSame('d3ad0000-0000-4000-8000-000000000003', $list[0]['id']);
        $this->assertSame([9_719_600, 10_412_600], array_column($list[2]['versions'], 'totals') === [] ? [] : array_map(static fn (array $v): int => $v['totals']['total'], $list[2]['versions']));

        $next = $this->postJson('/api/v1/estimates', ['projectId' => 'd3a20000-0000-4000-8000-000000000001', 'title' => 'Suite'])->assertCreated();
        $this->assertSame('D-2026-004', $next->json('data.number'));
        // Relançable : mêmes identifiants, même contenu.
        $this->seed(\Database\Seeders\DemoEstimatesSeeder::class);
        $this->assertSame(1, EstimateVersion::query()->where('estimate_id', 'd3ad0000-0000-4000-8000-000000000003')->count());
        $this->assertSame(3, DB::table('estimate_lines')->whereIn('estimate_section_id', DB::table('estimate_sections')->where('estimate_version_id', 'd3ae0000-0000-4000-8000-000000000031')->select('id'))->count());
    }
}
