<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Enums\Role;
use App\Models\AuditEvent;
use App\Models\Client;
use App\Models\Level;
use App\Models\MetreLine;
use App\Models\Project;
use App\Models\Room;
use App\Models\WorkItem;
use App\Support\LocalDate;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\CreatesUsers;
use Tests\TestCase;

final class MetreLinesTest extends TestCase
{
    use CreatesUsers;
    use RefreshDatabase;

    private Project $project;

    private Level $level;

    protected function setUp(): void
    {
        parent::setUp();
        $this->project = Project::factory()->create(['reference' => 'P-2026-900']);
        $this->level = Level::unguarded(fn (): Level => Level::query()->create(['project_id' => $this->project->id, 'name' => 'RDC', 'position' => 1]));
    }

    /** @param array<string, mixed> $override */
    private function room(array $override = [], ?Project $project = null): Room
    {
        $project ??= $this->project;
        $level = $project->is($this->project)
            ? $this->level
            : Level::unguarded(fn (): Level => Level::query()->create(['project_id' => $project->id, 'name' => 'RDC', 'position' => 1]));

        return Room::unguarded(fn (): Room => Room::query()->create(array_merge([
            'project_id' => $project->id, 'level_id' => $level->id, 'name' => 'Séjour',
            'length' => 6.4, 'width' => 4.8, 'height' => 2.8,
            'openings' => [
                ['id' => 'o1', 'label' => 'Porte', 'width' => 0.9, 'height' => 2.1, 'quantity' => 1],
                ['id' => 'o2', 'label' => 'Fenêtre', 'width' => 1.2, 'height' => 1.2, 'quantity' => 2],
            ],
            'source' => 'plan', 'status' => 'validee', 'recorded_by_name' => 'Quelqu’un', 'recorded_at' => now(), 'validated_at' => now(),
        ], $override)));
    }

    /** @param array<string, mixed> $override */
    private function item(array $override = []): WorkItem
    {
        return WorkItem::factory()->create(array_merge(['unit' => 'm2'], $override));
    }

    /**
     * @param  array<string, mixed>  $override
     * @return array<string, mixed>
     */
    private function floorPayload(WorkItem $item, Room $room, array $override = []): array
    {
        return array_merge([
            'workItemId' => $item->id, 'method' => 'room_floor_area', 'roomId' => $room->id,
            'inputs' => [], 'note' => null, 'status' => 'calculee',
        ], $override);
    }

    private function url(?Project $project = null): string
    {
        return '/api/v1/projects/'.($project ?? $this->project)->id.'/metre-lines';
    }

    /** @param array<string, mixed> $override */
    private function line(WorkItem $item, Room $room, array $override = []): MetreLine
    {
        return MetreLine::unguarded(fn (): MetreLine => MetreLine::query()->create(array_merge([
            'project_id' => $this->project->id, 'work_item_id' => $item->id, 'room_id' => $room->id, 'method' => 'room_floor_area',
            'inputs' => [], 'result' => ['value' => 30.72, 'unit' => 'm2', 'formula' => 'L × l', 'params' => ['L' => 6.4, 'l' => 4.8], 'status' => 'calculee', 'manual' => false],
            'quantity' => 30.72, 'unit' => 'm2', 'status' => 'calculee', 'recorded_by_name' => 'Quelqu’un', 'recorded_at' => now(),
        ], $override)));
    }

    // ---------------------------------------------------------------- Droits

    public function test_un_visiteur_non_connecte_est_refuse(): void
    {
        $this->getJson($this->url())->assertStatus(401);
        $this->postJson($this->url(), [])->assertStatus(401);
    }

    public function test_la_lecture_demande_le_droit_de_consulter_le_metre(): void
    {
        $item = $this->item();
        $this->line($item, $this->room());

        foreach ([Role::Admin, Role::Responsable, Role::Metreur, Role::Commercial] as $role) {
            $this->actingAsRole($role);
            $this->getJson($this->url())->assertOk()->assertJsonCount(1, 'data');
        }
        foreach ([Role::Comptable, Role::Magasinier] as $role) {
            $this->actingAsRole($role);
            $this->getJson($this->url())->assertStatus(403);
        }
        // Le compte client n'a pas accès au métré, même de son propre projet.
        $client = Client::factory()->create();
        $own = Project::factory()->forClient($client)->create();
        $this->actingAsRole(Role::Client, $client->id);
        $this->getJson($this->url($own))->assertStatus(403);
    }

    public function test_seuls_admin_responsable_et_metreur_creent_une_ligne(): void
    {
        $item = $this->item();
        $room = $this->room();

        foreach ([Role::Admin, Role::Responsable, Role::Metreur] as $role) {
            $this->actingAsRole($role);
            $this->postJson($this->url(), $this->floorPayload($item, $room))->assertCreated();
        }
        foreach ([Role::Commercial, Role::Comptable, Role::Magasinier, Role::Client] as $role) {
            $this->actingAsRole($role);
            $this->postJson($this->url(), $this->floorPayload($item, $room))->assertStatus(403);
        }
        $this->assertSame(3, MetreLine::query()->count());
    }

    public function test_le_refus_precede_la_validation(): void
    {
        $this->actingAsRole(Role::Commercial);

        $this->postJson($this->url(), [])->assertStatus(403);
    }

    // ------------------------------------------------ Le serveur calcule le résultat

    public function test_le_serveur_calcule_le_resultat_et_ignore_celui_de_la_requete(): void
    {
        $user = $this->actingAsRole(Role::Metreur);
        $item = $this->item();
        $room = $this->room();

        $this->postJson($this->url(), $this->floorPayload($item, $room, [
            'result' => ['value' => 999, 'unit' => 'm2', 'formula' => 'truquée', 'params' => [], 'status' => 'calculee', 'manual' => false],
        ]))
            ->assertCreated()
            ->assertJsonPath('data.result.value', 30.72)
            ->assertJsonPath('data.result.unit', 'm2')
            ->assertJsonPath('data.result.formula', 'L × l')
            ->assertJsonPath('data.result.params', ['L' => 6.4, 'l' => 4.8])
            ->assertJsonPath('data.result.status', 'calculee')
            ->assertJsonPath('data.result.manual', false)
            ->assertJsonPath('data.inputs', [])
            ->assertJsonPath('data.projectId', $this->project->id)
            ->assertJsonPath('data.workItemId', $item->id)
            ->assertJsonPath('data.roomId', $room->id)
            ->assertJsonPath('data.method', 'room_floor_area')
            ->assertJsonPath('data.recordedBy', $user->name)
            ->assertJsonPath('data.recordedAt', LocalDate::today())
            ->assertJsonMissingPath('data.note')
            ->assertJsonMissingPath('data.validatedBy');

        $this->assertDatabaseHas('metre_lines', ['quantity' => 30.72, 'unit' => 'm2']);
        $this->assertDatabaseHas('audit_events', ['action' => 'metre.cree', 'target' => 'P-2026-900']);
    }

    public function test_inputs_et_params_sont_toujours_des_objets_json(): void
    {
        $this->actingAsRole(Role::Metreur);
        $item = $this->item(['unit' => 'm3']);

        $json = $this->postJson($this->url(), [
            'workItemId' => $item->id, 'method' => 'manual', 'inputs' => ['value' => 2.5], 'status' => 'brouillon',
        ])->assertCreated()->getContent();

        $this->assertStringContainsString('"params":{}', (string) $json);
        $this->assertStringContainsString('"inputs":{"value":2.5}', (string) $json);
    }

    public function test_le_statut_d_une_nouvelle_ligne_vient_du_calcul_pas_de_la_requete(): void
    {
        $this->actingAsRole(Role::Metreur);
        $item = $this->item();
        $room = $this->room();

        foreach (['validee', 'rejetee', 'brouillon'] as $asked) {
            $this->postJson($this->url(), $this->floorPayload($item, $room, ['status' => $asked]))
                ->assertCreated()->assertJsonPath('data.status', 'calculee')->assertJsonMissingPath('data.validatedAt');
        }
    }

    public function test_un_ouvrage_structurel_ou_une_piece_non_validee_donne_a_verifier(): void
    {
        $this->actingAsRole(Role::Metreur);
        $structural = $this->item(['unit' => 'm3', 'structural' => true]);
        $volumeRoom = $this->room();

        $this->postJson($this->url(), ['workItemId' => $structural->id, 'method' => 'room_volume', 'roomId' => $volumeRoom->id, 'inputs' => [], 'status' => 'calculee'])
            ->assertCreated()->assertJsonPath('data.status', 'a_verifier')->assertJsonPath('data.result.status', 'a_verifier');

        $draftRoom = $this->room(['name' => 'Cuisine', 'status' => 'brouillon', 'validated_at' => null]);
        $this->postJson($this->url(), $this->floorPayload($this->item(), $draftRoom))
            ->assertCreated()->assertJsonPath('data.status', 'a_verifier');
    }

    public function test_une_saisie_manuelle_reste_en_brouillon(): void
    {
        $this->actingAsRole(Role::Metreur);
        $item = $this->item(['unit' => 'm3']);

        $this->postJson($this->url(), ['workItemId' => $item->id, 'method' => 'manual', 'inputs' => ['value' => 2.5], 'note' => 'Estimation provisoire.', 'status' => 'calculee'])
            ->assertCreated()
            ->assertJsonPath('data.status', 'brouillon')
            ->assertJsonPath('data.result.manual', true)
            ->assertJsonPath('data.result.value', 2.5)
            ->assertJsonPath('data.result.unit', 'm3')
            ->assertJsonPath('data.result.formula', 'Saisie manuelle')
            ->assertJsonPath('data.note', 'Estimation provisoire.');
    }

    public function test_formules_a_saisie_libre_et_champs_etrangers_ecartes(): void
    {
        $this->actingAsRole(Role::Metreur);
        $surface = $this->item(['unit' => 'm2']);
        $volume = $this->item(['unit' => 'm3']);
        $room = $this->room();

        // « height » et la pièce ne servent pas à une surface rectangulaire : ils ne sont pas conservés.
        $this->postJson($this->url(), ['workItemId' => $surface->id, 'method' => 'rect_area', 'roomId' => $room->id, 'inputs' => ['length' => 5, 'width' => 3.2, 'height' => 9], 'status' => 'calculee'])
            ->assertCreated()
            ->assertJsonPath('data.result.value', 16)
            ->assertJsonPath('data.inputs', ['length' => 5, 'width' => 3.2])
            ->assertJsonMissingPath('data.roomId');

        $this->postJson($this->url(), ['workItemId' => $volume->id, 'method' => 'box_volume', 'inputs' => ['length' => 3, 'width' => 2, 'height' => 0.15], 'status' => 'calculee'])
            ->assertCreated()->assertJsonPath('data.result.value', 0.9)->assertJsonPath('data.result.params', ['L' => 3, 'l' => 2, 'h' => 0.15]);
    }

    public function test_une_requete_ne_peut_forcer_ni_projet_ni_auteur_ni_validation_ni_identifiant(): void
    {
        $user = $this->actingAsRole(Role::Metreur);
        $item = $this->item();
        $room = $this->room();
        $other = Project::factory()->create();

        $response = $this->postJson($this->url(), $this->floorPayload($item, $room, [
            'projectId' => $other->id, 'recordedBy' => 'Quelqu’un d’autre', 'recordedAt' => '2020-01-01',
            'validatedBy' => 'Moi', 'validatedAt' => '2020-01-01', 'id' => 'force-id', 'quantity' => 1,
        ]))->assertCreated();

        $response->assertJsonPath('data.projectId', $this->project->id)
            ->assertJsonPath('data.recordedBy', $user->name)
            ->assertJsonPath('data.recordedAt', LocalDate::today())
            ->assertJsonMissingPath('data.validatedBy')
            ->assertJsonPath('data.result.value', 30.72);
        $this->assertNotSame('force-id', $response->json('data.id'));
    }

    // ------------------------------------------------------------ Validation

    public function test_validation_de_la_saisie(): void
    {
        $this->actingAsRole(Role::Metreur);
        $item = $this->item();
        $room = $this->room();

        $this->postJson($this->url(), $this->floorPayload($item, $room, ['method' => 'inconnue', 'status' => 'incertaine']))
            ->assertStatus(422)->assertJsonValidationErrors(['method', 'status']);
        $this->postJson($this->url(), $this->floorPayload($item, $room, ['workItemId' => '00000000-0000-4000-8000-000000000000']))
            ->assertStatus(422)->assertJsonValidationErrors(['workItemId']);
        $this->postJson($this->url(), $this->floorPayload($item, $room, ['workItemId' => 'pas-un-uuid']))
            ->assertStatus(422)->assertJsonValidationErrors(['workItemId']);
        $this->postJson($this->url(), $this->floorPayload($item, $room, ['roomId' => 'pas-un-uuid']))
            ->assertStatus(422)->assertJsonValidationErrors(['roomId']);
        $this->postJson($this->url(), [])->assertStatus(422)->assertJsonValidationErrors(['workItemId', 'method', 'status']);
        $this->assertDatabaseCount('metre_lines', 0);
    }

    public function test_une_methode_de_piece_exige_une_piece_du_meme_projet(): void
    {
        $this->actingAsRole(Role::Metreur);
        $item = $this->item();
        $foreignRoom = $this->room([], Project::factory()->create());

        $this->postJson($this->url(), $this->floorPayload($item, $this->room(), ['roomId' => null]))
            ->assertStatus(422)->assertJsonValidationErrors(['roomId'])->assertJsonPath('message', 'Choisissez une pièce');
        $this->postJson($this->url(), $this->floorPayload($item, $foreignRoom))
            ->assertStatus(422)->assertJsonValidationErrors(['roomId'])->assertJsonPath('message', 'Cette pièce n’appartient pas à ce projet.');
        $this->postJson($this->url(), $this->floorPayload($item, $this->room(), ['roomId' => '00000000-0000-4000-8000-000000000000']))
            ->assertStatus(422)->assertJsonValidationErrors(['roomId']);
    }

    public function test_dimensions_quantites_et_unites_invalides(): void
    {
        $this->actingAsRole(Role::Metreur);
        $surface = $this->item(['unit' => 'm2']);
        $room = $this->room();

        $this->postJson($this->url(), ['workItemId' => $surface->id, 'method' => 'rect_area', 'inputs' => ['length' => 0, 'width' => 3], 'status' => 'calculee'])
            ->assertStatus(422)->assertJsonValidationErrors(['inputs.length']);
        $this->postJson($this->url(), ['workItemId' => $surface->id, 'method' => 'rect_area', 'inputs' => ['length' => 2, 'width' => 1001], 'status' => 'calculee'])
            ->assertStatus(422)->assertJsonValidationErrors(['inputs.width']);
        $this->postJson($this->url(), ['workItemId' => $surface->id, 'method' => 'rect_area', 'inputs' => ['length' => 'abc', 'width' => 1], 'status' => 'calculee'])
            ->assertStatus(422)->assertJsonValidationErrors(['inputs.length']);
        $this->postJson($this->url(), ['workItemId' => $surface->id, 'method' => 'manual', 'inputs' => ['value' => 0], 'status' => 'calculee'])
            ->assertStatus(422)->assertJsonValidationErrors(['inputs.value']);
        // Une surface ne se range pas dans un ouvrage compté en m³.
        $volume = $this->item(['unit' => 'm3']);
        $this->postJson($this->url(), $this->floorPayload($volume, $room))
            ->assertStatus(422)->assertJsonValidationErrors(['workItemId'])->assertJsonPath('message', 'L’unité du calcul ne correspond pas à celle de l’ouvrage');
        $this->assertDatabaseCount('metre_lines', 0);
    }

    public function test_les_ouvertures_qui_depassent_le_mur_sont_refusees(): void
    {
        $this->actingAsRole(Role::Metreur);
        $room = $this->room([
            'length' => 2, 'width' => 2, 'height' => 2.5,
            'openings' => [['id' => 'o', 'label' => 'Baie', 'width' => 5, 'height' => 2, 'quantity' => 3]],
        ]);

        $this->postJson($this->url(), $this->floorPayload($this->item(), $room, ['method' => 'room_wall_area']))
            ->assertStatus(422)->assertJsonValidationErrors(['roomId'])->assertJsonPath('message', 'Les ouvertures dépassent la surface du mur');
    }

    public function test_un_ouvrage_desactive_ne_recoit_pas_de_nouvelle_ligne(): void
    {
        $this->actingAsRole(Role::Metreur);
        $item = $this->item(['active' => false]);

        $this->postJson($this->url(), $this->floorPayload($item, $this->room()))->assertStatus(422)->assertJsonValidationErrors(['workItemId']);
    }

    // ---------------------------------------------------------- Modification

    public function test_modification_recalcule_et_remet_une_quantite_nouvelle_a_verifier(): void
    {
        $this->actingAsRole(Role::Responsable);
        $item = $this->item();
        $room = $this->room();
        $line = $this->line($item, $room, ['status' => 'validee', 'validated_at' => now(), 'validated_by_name' => 'Hery']);

        // Même quantité : le statut demandé est respecté.
        $this->putJson("/api/v1/metre-lines/{$line->id}", $this->floorPayload($item, $room, ['status' => 'validee', 'note' => 'Une note']))
            ->assertOk()->assertJsonPath('data.status', 'validee')->assertJsonPath('data.note', 'Une note');

        // Autre méthode, donc autre quantité : la mesure repart du calcul, même pour un validateur.
        $this->putJson("/api/v1/metre-lines/{$line->id}", $this->floorPayload($item, $room, ['method' => 'room_perimeter', 'status' => 'validee']))
            ->assertStatus(422)->assertJsonValidationErrors(['workItemId']);
        $meters = $this->item(['unit' => 'm']);
        $this->putJson("/api/v1/metre-lines/{$line->id}", $this->floorPayload($meters, $room, ['method' => 'room_perimeter', 'status' => 'validee']))
            ->assertOk()
            ->assertJsonPath('data.status', 'calculee')
            ->assertJsonPath('data.result.value', 22.4)
            ->assertJsonMissingPath('data.validatedBy')
            ->assertJsonMissingPath('data.validatedAt');
        $this->assertDatabaseHas('audit_events', ['action' => 'metre.statut']);
        $this->assertDatabaseHas('audit_events', ['action' => 'metre.modifie']);
    }

    public function test_une_quantite_modifiee_ignore_le_statut_demande(): void
    {
        $this->actingAsRole(Role::Metreur);
        $item = $this->item(['unit' => 'm3']);
        $line = $this->line($item, $this->room(), [
            'room_id' => null, 'method' => 'manual', 'inputs' => ['value' => 2.5], 'status' => 'a_verifier',
            'result' => ['value' => 2.5, 'unit' => 'm3', 'formula' => 'Saisie manuelle', 'params' => [], 'status' => 'calculee', 'manual' => true],
            'quantity' => 2.5, 'unit' => 'm3',
        ]);

        // Le métreur demande « validée » en même temps qu'il change la quantité : pas de refus, mais pas de validation.
        $this->putJson("/api/v1/metre-lines/{$line->id}", ['workItemId' => $item->id, 'method' => 'manual', 'inputs' => ['value' => 3], 'status' => 'validee'])
            ->assertOk()->assertJsonPath('data.status', 'brouillon')->assertJsonPath('data.result.value', 3);
    }

    public function test_le_metreur_ne_peut_ni_valider_ni_rejeter_une_mesure_inchangee(): void
    {
        $this->actingAsRole(Role::Metreur);
        $item = $this->item();
        $room = $this->room();
        $line = $this->line($item, $room);

        foreach (['validee', 'rejetee'] as $status) {
            $this->putJson("/api/v1/metre-lines/{$line->id}", $this->floorPayload($item, $room, ['status' => $status]))->assertStatus(403);
        }
        $this->assertSame('calculee', $line->refresh()->status->value);
        foreach (['a_verifier', 'brouillon', 'calculee'] as $status) {
            $this->putJson("/api/v1/metre-lines/{$line->id}", $this->floorPayload($item, $room, ['status' => $status]))->assertOk()->assertJsonPath('data.status', $status);
        }
    }

    public function test_le_responsable_valide_et_la_date_de_validation_est_posee(): void
    {
        $user = $this->actingAsRole(Role::Responsable);
        $item = $this->item();
        $room = $this->room();
        $line = $this->line($item, $room);

        $this->putJson("/api/v1/metre-lines/{$line->id}", $this->floorPayload($item, $room, ['status' => 'validee']))
            ->assertOk()
            ->assertJsonPath('data.status', 'validee')
            ->assertJsonPath('data.validatedBy', $user->name)
            ->assertJsonPath('data.validatedAt', LocalDate::today());
        $this->assertDatabaseHas('metre_lines', ['id' => $line->id, 'validated_by' => $user->id]);
        $this->assertDatabaseHas('audit_events', ['action' => 'metre.statut']);
    }

    public function test_une_mesure_signalee_a_verifier_ne_peut_pas_etre_declaree_calculee(): void
    {
        $this->actingAsRole(Role::Responsable);
        $structural = $this->item(['unit' => 'm3', 'structural' => true]);
        $room = $this->room();
        $line = $this->line($structural, $room, [
            'method' => 'room_volume', 'quantity' => 86.016, 'unit' => 'm3', 'status' => 'a_verifier',
            'result' => ['value' => 86.016, 'unit' => 'm3', 'formula' => 'L × l × h', 'params' => ['L' => 6.4, 'l' => 4.8, 'h' => 2.8], 'status' => 'a_verifier', 'manual' => false],
        ]);
        $payload = ['workItemId' => $structural->id, 'method' => 'room_volume', 'roomId' => $room->id, 'inputs' => [], 'status' => 'calculee'];

        $this->putJson("/api/v1/metre-lines/{$line->id}", $payload)
            ->assertStatus(422)->assertJsonValidationErrors(['status']);
        // La validation humaine, elle, est permise à ce profil.
        $this->putJson("/api/v1/metre-lines/{$line->id}", array_merge($payload, ['status' => 'validee']))->assertOk()->assertJsonPath('data.status', 'validee');
    }

    public function test_une_saisie_manuelle_ne_peut_pas_etre_declaree_calculee(): void
    {
        $this->actingAsRole(Role::Responsable);
        $item = $this->item(['unit' => 'm3']);
        $line = $this->line($item, $this->room(), [
            'room_id' => null, 'method' => 'manual', 'inputs' => ['value' => 2.5], 'status' => 'brouillon', 'quantity' => 2.5, 'unit' => 'm3',
            'result' => ['value' => 2.5, 'unit' => 'm3', 'formula' => 'Saisie manuelle', 'params' => [], 'status' => 'calculee', 'manual' => true],
        ]);

        $this->putJson("/api/v1/metre-lines/{$line->id}", ['workItemId' => $item->id, 'method' => 'manual', 'inputs' => ['value' => 2.5], 'status' => 'calculee'])
            ->assertStatus(422)->assertJsonValidationErrors(['status']);
    }

    public function test_une_mesure_validee_est_verrouillee_pour_le_metreur(): void
    {
        $item = $this->item();
        $room = $this->room();
        $line = $this->line($item, $room, ['status' => 'validee', 'validated_at' => now(), 'validated_by_name' => 'Hery']);

        $this->actingAsRole(Role::Metreur);
        $this->putJson("/api/v1/metre-lines/{$line->id}", $this->floorPayload($item, $room, ['status' => 'validee', 'note' => 'Piraté']))->assertStatus(403);
        $this->putJson("/api/v1/metre-lines/{$line->id}", $this->floorPayload($item, $room, ['status' => 'brouillon']))->assertStatus(403);
        $this->deleteJson("/api/v1/metre-lines/{$line->id}")->assertStatus(403);
        $this->assertDatabaseHas('metre_lines', ['id' => $line->id, 'status' => 'validee', 'note' => null]);

        $this->actingAsRole(Role::Responsable);
        $this->putJson("/api/v1/metre-lines/{$line->id}", $this->floorPayload($item, $room, ['status' => 'validee', 'note' => 'Corrigé']))->assertOk();
    }

    public function test_la_validation_n_est_pas_rejouee_tant_que_la_mesure_reste_validee(): void
    {
        $this->actingAsRole(Role::Responsable);
        $item = $this->item();
        $room = $this->room();
        $line = $this->line($item, $room, ['status' => 'validee', 'validated_at' => '2026-10-01 08:00:00', 'validated_by_name' => 'Hery']);

        $this->putJson("/api/v1/metre-lines/{$line->id}", $this->floorPayload($item, $room, ['status' => 'validee', 'note' => 'Précision']))->assertOk();

        $this->assertDatabaseHas('metre_lines', ['id' => $line->id, 'validated_at' => '2026-10-01 08:00:00']);
    }

    public function test_modification_demande_le_droit_de_modifier_le_metre(): void
    {
        $item = $this->item();
        $room = $this->room();
        $line = $this->line($item, $room);

        foreach ([Role::Commercial, Role::Comptable, Role::Magasinier] as $role) {
            $this->actingAsRole($role);
            $this->putJson("/api/v1/metre-lines/{$line->id}", $this->floorPayload($item, $room, ['note' => 'Piraté']))->assertStatus(403);
            $this->deleteJson("/api/v1/metre-lines/{$line->id}")->assertStatus(403);
        }
        // Le compte client n'a pas le droit de modifier ; et pour la suppression, la ligne d'un autre client est « introuvable ».
        $this->actingAsRole(Role::Client, Client::factory()->create()->id);
        $this->putJson("/api/v1/metre-lines/{$line->id}", $this->floorPayload($item, $room, ['note' => 'Piraté']))->assertStatus(403);
        $this->deleteJson("/api/v1/metre-lines/{$line->id}")->assertStatus(404);
        $this->assertDatabaseHas('metre_lines', ['id' => $line->id, 'note' => null]);
    }

    // --------------------------------------------------------- Instantané, liste

    public function test_le_resultat_reste_un_instantane_si_la_piece_change_ensuite(): void
    {
        $item = $this->item();
        $room = $this->room();

        $this->actingAsRole(Role::Responsable);
        $id = $this->postJson($this->url(), $this->floorPayload($item, $room))->assertCreated()->json('data.id');

        // La pièce est agrandie après coup : la ligne garde le calcul d'origine.
        $this->putJson("/api/v1/rooms/{$room->id}", [
            'name' => 'Séjour', 'levelId' => $this->level->id, 'length' => 10, 'width' => 10, 'height' => 2.8,
            'openings' => [], 'source' => 'plan', 'status' => 'validee',
        ])->assertOk();

        $this->getJson($this->url())->assertOk()
            ->assertJsonPath('data.0.id', $id)
            ->assertJsonPath('data.0.result.value', 30.72)
            ->assertJsonPath('data.0.result.params', ['L' => 6.4, 'l' => 4.8]);
    }

    public function test_une_piece_utilisee_par_une_ligne_ne_se_supprime_pas(): void
    {
        $item = $this->item();
        $room = $this->room();
        $line = $this->line($item, $room);

        $this->actingAsRole(Role::Admin);
        $this->deleteJson("/api/v1/rooms/{$room->id}")
            ->assertStatus(422)
            ->assertJsonPath('message', 'Cette pièce est utilisée par des lignes de métré. Supprimez-les d’abord.');
        $this->assertDatabaseHas('rooms', ['id' => $room->id]);

        $this->deleteJson("/api/v1/metre-lines/{$line->id}")->assertNoContent();
        $this->deleteJson("/api/v1/rooms/{$room->id}")->assertNoContent();
    }

    public function test_la_liste_est_celle_du_projet_dans_l_ordre_de_saisie(): void
    {
        $this->actingAsRole(Role::Commercial);
        $item = $this->item();
        $room = $this->room();
        $first = $this->line($item, $room, ['created_at' => '2026-10-14 08:00:01']);
        $second = $this->line($item, $room, ['created_at' => '2026-10-14 08:00:02']);
        $other = Project::factory()->create();
        $otherRoom = $this->room([], $other);
        MetreLine::unguarded(fn () => MetreLine::query()->create([
            'project_id' => $other->id, 'work_item_id' => $item->id, 'room_id' => $otherRoom->id, 'method' => 'room_floor_area', 'inputs' => [],
            'result' => ['value' => 1, 'unit' => 'm2', 'formula' => 'L × l', 'params' => [], 'status' => 'calculee', 'manual' => false],
            'quantity' => 1, 'unit' => 'm2', 'status' => 'calculee', 'recorded_by_name' => 'X', 'recorded_at' => now(),
        ]));

        $this->assertSame([$first->id, $second->id], $this->getJson($this->url())->assertOk()->json('data.*.id'));
        $this->getJson($this->url($other))->assertOk()->assertJsonCount(1, 'data');
    }

    // ------------------------------------------------------------ Suppression

    public function test_suppression_d_une_ligne_non_validee(): void
    {
        $this->actingAsRole(Role::Metreur);
        $item = $this->item(['code' => 'RV-01']);
        $line = $this->line($item, $this->room());

        $this->deleteJson("/api/v1/metre-lines/{$line->id}")->assertNoContent();

        $this->assertDatabaseMissing('metre_lines', ['id' => $line->id]);
        $this->assertDatabaseHas('audit_events', ['action' => 'metre.supprime', 'target' => 'P-2026-900']);
    }

    public function test_identifiants_inconnus_ou_mal_formes_donnent_404(): void
    {
        $this->actingAsRole(Role::Admin);
        $item = $this->item();
        $room = $this->room();

        $this->getJson('/api/v1/projects/00000000-0000-4000-8000-000000000000/metre-lines')->assertStatus(404);
        $this->getJson('/api/v1/projects/pas-un-uuid/metre-lines')->assertStatus(404);
        $this->postJson('/api/v1/projects/pas-un-uuid/metre-lines', $this->floorPayload($item, $room))->assertStatus(404);
        $this->putJson('/api/v1/metre-lines/pas-un-uuid', $this->floorPayload($item, $room))->assertStatus(404);
        $this->putJson('/api/v1/metre-lines/00000000-0000-4000-8000-000000000000', $this->floorPayload($item, $room))->assertStatus(404);
        $this->deleteJson('/api/v1/metre-lines/pas-un-uuid')->assertStatus(404);
    }

    public function test_aucun_secret_n_est_journalise(): void
    {
        $this->actingAsRole(Role::Metreur);
        $item = $this->item(['unit' => 'm3']);

        $this->postJson($this->url(), ['workItemId' => $item->id, 'method' => 'manual', 'inputs' => ['value' => 2], 'note' => 'note-confidentielle', 'status' => 'brouillon'])->assertCreated();

        foreach (AuditEvent::all() as $event) {
            $this->assertStringNotContainsString('note-confidentielle', $event->label.$event->target);
        }
    }
}
