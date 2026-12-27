<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Enums\Role;
use App\Models\AuditEvent;
use App\Models\Client;
use App\Models\Level;
use App\Models\Project;
use App\Models\Room;
use App\Support\LocalDate;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\CreatesUsers;
use Tests\TestCase;

final class StructureTest extends TestCase
{
    use CreatesUsers;
    use RefreshDatabase;

    private function level(Project $project, string $name = 'Rez-de-chaussée', int $position = 1): Level
    {
        return Level::unguarded(fn (): Level => Level::query()->create(['project_id' => $project->id, 'name' => $name, 'position' => $position]));
    }

    /** @param array<string, mixed> $override */
    private function room(Project $project, Level $level, array $override = []): Room
    {
        return Room::unguarded(fn (): Room => Room::query()->create(array_merge([
            'project_id' => $project->id, 'level_id' => $level->id, 'name' => 'Séjour',
            'length' => 6.4, 'width' => 4.8, 'height' => 2.8, 'openings' => [],
            'source' => 'plan', 'status' => 'brouillon', 'recorded_by_name' => 'Quelqu’un', 'recorded_at' => now(),
        ], $override)));
    }

    /**
     * @param  array<string, mixed>  $override
     * @return array<string, mixed>
     */
    private function roomPayload(Level $level, array $override = []): array
    {
        return array_merge([
            'name' => 'Cuisine', 'levelId' => $level->id,
            'length' => 3.5, 'width' => 3.2, 'height' => 2.8,
            'openings' => [['label' => 'Fenêtre', 'width' => 1.2, 'height' => 1.2, 'quantity' => 2]],
            'source' => 'releve_chantier', 'sourceNote' => null, 'status' => 'brouillon',
        ], $override);
    }

    // ---------------------------------------------------------------- Lecture

    public function test_la_structure_est_reservee_a_ceux_qui_consultent_le_metre(): void
    {
        $client = Client::factory()->create();
        $project = Project::factory()->forClient($client)->create();
        $level = $this->level($project);
        $this->room($project, $level);

        $this->getJson("/api/v1/projects/{$project->id}/structure")->assertStatus(401);

        foreach ([Role::Admin, Role::Responsable, Role::Metreur, Role::Commercial] as $role) {
            $this->actingAsRole($role);
            $this->getJson("/api/v1/projects/{$project->id}/structure")
                ->assertOk()
                ->assertJsonCount(1, 'data.levels')
                ->assertJsonCount(1, 'data.rooms');
        }
        foreach ([Role::Comptable, Role::Magasinier] as $role) {
            $this->actingAsRole($role);
            $this->getJson("/api/v1/projects/{$project->id}/structure")->assertStatus(403);
        }
    }

    public function test_un_compte_client_n_a_pas_acces_au_metre_meme_de_son_projet(): void
    {
        $own = Client::factory()->create();
        $other = Client::factory()->create();
        $mine = Project::factory()->forClient($own)->create();
        $theirs = Project::factory()->forClient($other)->create();
        $this->actingAsRole(Role::Client, $own->id);

        $this->getJson("/api/v1/projects/{$mine->id}/structure")->assertStatus(403);
        $this->getJson("/api/v1/projects/{$theirs->id}/structure")->assertStatus(404);
    }

    public function test_forme_de_la_structure(): void
    {
        $this->actingAsRole(Role::Metreur);
        $project = Project::factory()->create();
        $ground = $this->level($project, 'Rez-de-chaussée', 1);
        $this->level($project, 'Étage 1', 2);
        $this->room($project, $ground, ['openings' => [['id' => 'o1', 'label' => 'Porte', 'width' => 0.9, 'height' => 2.1, 'quantity' => 1]], 'source_note' => 'Indice B']);

        $this->getJson("/api/v1/projects/{$project->id}/structure")
            ->assertOk()
            ->assertJsonPath('data.levels.0.name', 'Rez-de-chaussée')
            ->assertJsonPath('data.levels.0.order', 1)
            ->assertJsonPath('data.levels.1.order', 2)
            ->assertJsonPath('data.levels.0.projectId', $project->id)
            ->assertJsonPath('data.rooms.0.length', 6.4)
            ->assertJsonPath('data.rooms.0.openings.0.label', 'Porte')
            ->assertJsonPath('data.rooms.0.sourceNote', 'Indice B')
            ->assertJsonPath('data.rooms.0.status', 'brouillon')
            ->assertJsonPath('data.rooms.0.recordedBy', 'Quelqu’un')
            ->assertJsonMissingPath('data.rooms.0.validatedAt');
    }

    public function test_la_structure_d_un_projet_ne_montre_pas_celle_d_un_autre(): void
    {
        $this->actingAsRole(Role::Metreur);
        $one = Project::factory()->create();
        $two = Project::factory()->create();
        $this->room($one, $this->level($one));
        $this->level($two);

        $this->getJson("/api/v1/projects/{$two->id}/structure")->assertOk()->assertJsonCount(0, 'data.rooms');
    }

    public function test_projet_inconnu_ou_mal_forme_donne_404(): void
    {
        $this->actingAsRole(Role::Admin);

        $this->getJson('/api/v1/projects/00000000-0000-4000-8000-000000000000/structure')->assertStatus(404);
        $this->getJson('/api/v1/projects/pas-un-uuid/structure')->assertStatus(404);
        $this->postJson('/api/v1/projects/pas-un-uuid/levels', ['name' => 'RDC'])->assertStatus(404);
    }

    // ----------------------------------------------------------------- Niveaux

    public function test_creation_de_niveaux_positions_successives(): void
    {
        $this->actingAsRole(Role::Metreur);
        $project = Project::factory()->create();

        $this->postJson("/api/v1/projects/{$project->id}/levels", ['name' => 'Rez-de-chaussée'])
            ->assertCreated()->assertJsonPath('data.order', 1)->assertJsonPath('data.projectId', $project->id);
        $this->postJson("/api/v1/projects/{$project->id}/levels", ['name' => 'Étage 1'])
            ->assertCreated()->assertJsonPath('data.order', 2);

        $other = Project::factory()->create();
        $this->postJson("/api/v1/projects/{$other->id}/levels", ['name' => 'RDC'])->assertCreated()->assertJsonPath('data.order', 1);
        $this->assertDatabaseHas('audit_events', ['action' => 'niveau.cree']);
    }

    public function test_les_positions_ne_se_reutilisent_pas_apres_une_suppression(): void
    {
        $this->actingAsRole(Role::Metreur);
        $project = Project::factory()->create();
        $a = $this->level($project, 'A', 1);
        $this->level($project, 'B', 2);

        $this->deleteJson("/api/v1/levels/{$a->id}")->assertNoContent();
        $this->postJson("/api/v1/projects/{$project->id}/levels", ['name' => 'C'])->assertCreated()->assertJsonPath('data.order', 3);
    }

    public function test_nom_de_niveau_obligatoire(): void
    {
        $this->actingAsRole(Role::Metreur);
        $project = Project::factory()->create();

        $this->postJson("/api/v1/projects/{$project->id}/levels", ['name' => ''])->assertStatus(422)->assertJsonValidationErrors(['name']);
        $this->postJson("/api/v1/projects/{$project->id}/levels", ['name' => str_repeat('x', 101)])->assertStatus(422);
    }

    public function test_renommer_un_niveau(): void
    {
        $this->actingAsRole(Role::Metreur);
        $level = $this->level(Project::factory()->create());

        $this->putJson("/api/v1/levels/{$level->id}", ['name' => 'Sous-sol'])->assertOk()->assertJsonPath('data.name', 'Sous-sol');
        $this->assertDatabaseHas('audit_events', ['action' => 'niveau.modifie']);
    }

    public function test_supprimer_un_niveau_vide_mais_pas_un_niveau_avec_des_pieces(): void
    {
        $this->actingAsRole(Role::Metreur);
        $project = Project::factory()->create();
        $empty = $this->level($project, 'Vide', 1);
        $full = $this->level($project, 'Plein', 2);
        $this->room($project, $full);

        $this->deleteJson("/api/v1/levels/{$full->id}")
            ->assertStatus(422)
            ->assertJsonPath('message', 'Ce niveau contient encore des pièces. Déplacez-les ou supprimez-les d’abord.');
        $this->assertDatabaseHas('levels', ['id' => $full->id]);

        $this->deleteJson("/api/v1/levels/{$empty->id}")->assertNoContent();
        $this->assertDatabaseMissing('levels', ['id' => $empty->id]);
        $this->assertDatabaseHas('audit_events', ['action' => 'niveau.supprime']);
    }

    public function test_les_niveaux_demandent_le_droit_de_modifier_les_projets(): void
    {
        $project = Project::factory()->create();
        $level = $this->level($project);

        foreach ([Role::Commercial, Role::Comptable, Role::Magasinier] as $role) {
            $this->actingAsRole($role);
            $this->postJson("/api/v1/projects/{$project->id}/levels", ['name' => 'X'])->assertStatus(403);
            $this->putJson("/api/v1/levels/{$level->id}", ['name' => 'X'])->assertStatus(403);
            $this->deleteJson("/api/v1/levels/{$level->id}")->assertStatus(403);
        }
        $this->assertDatabaseHas('levels', ['id' => $level->id, 'name' => 'Rez-de-chaussée']);
    }

    public function test_un_compte_client_ne_touche_pas_aux_niveaux_d_un_autre_client(): void
    {
        $own = Client::factory()->create();
        $theirs = Project::factory()->create();
        $level = $this->level($theirs);
        $this->actingAsRole(Role::Client, $own->id);

        $this->deleteJson("/api/v1/levels/{$level->id}")->assertStatus(404);
        $this->assertDatabaseHas('levels', ['id' => $level->id]);
    }

    // ------------------------------------------------------------------ Pièces

    public function test_creation_d_une_piece_avec_tracabilite_et_identifiants_d_ouvertures(): void
    {
        $user = $this->actingAsRole(Role::Metreur);
        $project = Project::factory()->create(['reference' => 'P-2026-321']);
        $level = $this->level($project);

        $response = $this->postJson("/api/v1/projects/{$project->id}/rooms", $this->roomPayload($level))
            ->assertCreated()
            ->assertJsonPath('data.name', 'Cuisine')
            ->assertJsonPath('data.projectId', $project->id)
            ->assertJsonPath('data.levelId', $level->id)
            ->assertJsonPath('data.length', 3.5)
            ->assertJsonPath('data.status', 'brouillon')
            ->assertJsonPath('data.recordedBy', $user->name)
            ->assertJsonPath('data.recordedAt', LocalDate::today())
            ->assertJsonPath('data.openings.0.quantity', 2)
            ->assertJsonMissingPath('data.validatedAt')
            ->assertJsonMissingPath('data.sourceNote');

        $this->assertNotEmpty($response->json('data.openings.0.id'));
        $this->assertDatabaseHas('audit_events', ['action' => 'piece.cree', 'target' => 'P-2026-321']);
    }

    public function test_les_ouvertures_gardent_leur_identifiant_et_recoivent_un_libelle_par_defaut(): void
    {
        $this->actingAsRole(Role::Metreur);
        $project = Project::factory()->create();
        $level = $this->level($project);

        $this->postJson("/api/v1/projects/{$project->id}/rooms", $this->roomPayload($level, [
            'openings' => [['id' => 'mon-id', 'label' => '', 'width' => 0.9, 'height' => 2.1, 'quantity' => 1]],
        ]))
            ->assertCreated()
            ->assertJsonPath('data.openings.0.id', 'mon-id')
            ->assertJsonPath('data.openings.0.label', 'Ouverture');
    }

    public function test_une_piece_sans_ouverture_est_valide_mais_la_liste_doit_etre_presente(): void
    {
        $this->actingAsRole(Role::Metreur);
        $project = Project::factory()->create();
        $level = $this->level($project);

        $this->postJson("/api/v1/projects/{$project->id}/rooms", $this->roomPayload($level, ['openings' => []]))
            ->assertCreated()->assertJsonCount(0, 'data.openings');

        $payload = $this->roomPayload($level);
        unset($payload['openings']);
        $this->postJson("/api/v1/projects/{$project->id}/rooms", $payload)->assertStatus(422)->assertJsonValidationErrors(['openings']);
    }

    public function test_validation_des_dimensions_et_des_ouvertures(): void
    {
        $this->actingAsRole(Role::Metreur);
        $project = Project::factory()->create();
        $level = $this->level($project);
        $url = "/api/v1/projects/{$project->id}/rooms";

        $this->postJson($url, $this->roomPayload($level, ['name' => 'A', 'length' => 0, 'width' => -1, 'height' => 21]))
            ->assertStatus(422)->assertJsonValidationErrors(['name', 'length', 'width', 'height']);
        $this->postJson($url, $this->roomPayload($level, ['length' => 201]))->assertStatus(422)->assertJsonValidationErrors(['length']);
        $this->postJson($url, $this->roomPayload($level, ['openings' => [['width' => 1, 'height' => 1, 'quantity' => 0]]]))
            ->assertStatus(422)->assertJsonValidationErrors(['openings.0.quantity']);
        $this->postJson($url, $this->roomPayload($level, ['openings' => [['width' => 1, 'height' => 1, 'quantity' => 1.5]]]))
            ->assertStatus(422)->assertJsonValidationErrors(['openings.0.quantity']);
        $this->postJson($url, $this->roomPayload($level, ['openings' => [['width' => 21, 'height' => 1, 'quantity' => 1]]]))
            ->assertStatus(422)->assertJsonValidationErrors(['openings.0.width']);
        $this->postJson($url, $this->roomPayload($level, ['source' => 'rumeur', 'status' => 'incertaine']))
            ->assertStatus(422)->assertJsonValidationErrors(['source', 'status']);
        $this->assertDatabaseCount('rooms', 0);
    }

    public function test_les_ouvertures_ne_peuvent_pas_depasser_la_surface_des_murs(): void
    {
        $this->actingAsRole(Role::Metreur);
        $project = Project::factory()->create();
        $level = $this->level($project);

        // Murs : 2 × (2 + 2) × 2,5 = 20 m² ; ouvertures : 2 × 5 × 1 × 3 = 30 m².
        $this->postJson("/api/v1/projects/{$project->id}/rooms", $this->roomPayload($level, [
            'length' => 2, 'width' => 2, 'height' => 2.5,
            'openings' => [['width' => 5, 'height' => 2, 'quantity' => 3]],
        ]))->assertStatus(422)->assertJsonValidationErrors(['openings']);

        // Pile à la limite : accepté.
        $this->postJson("/api/v1/projects/{$project->id}/rooms", $this->roomPayload($level, [
            'length' => 2, 'width' => 2, 'height' => 2.5,
            'openings' => [['width' => 5, 'height' => 2, 'quantity' => 2]],
        ]))->assertCreated();
    }

    public function test_les_dimensions_sont_arrondies_a_trois_decimales(): void
    {
        $this->actingAsRole(Role::Metreur);
        $project = Project::factory()->create();
        $level = $this->level($project);

        $this->postJson("/api/v1/projects/{$project->id}/rooms", $this->roomPayload($level, ['length' => 3.45678, 'openings' => []]))
            ->assertCreated()->assertJsonPath('data.length', 3.457);
    }

    public function test_le_niveau_doit_appartenir_au_meme_projet(): void
    {
        $this->actingAsRole(Role::Metreur);
        $project = Project::factory()->create();
        $other = Project::factory()->create();
        $foreignLevel = $this->level($other);

        $this->postJson("/api/v1/projects/{$project->id}/rooms", $this->roomPayload($foreignLevel))
            ->assertStatus(422)->assertJsonValidationErrors(['levelId']);
        $this->postJson("/api/v1/projects/{$project->id}/rooms", $this->roomPayload($foreignLevel, ['levelId' => '00000000-0000-4000-8000-000000000000']))
            ->assertStatus(422)->assertJsonValidationErrors(['levelId']);

        $own = $this->level($project);
        $room = $this->room($project, $own);
        $this->putJson("/api/v1/rooms/{$room->id}", $this->roomPayload($foreignLevel))->assertStatus(422)->assertJsonValidationErrors(['levelId']);
        $this->assertSame($own->id, $room->refresh()->level_id);
    }

    public function test_une_requete_ne_peut_pas_forcer_le_projet_l_auteur_ni_la_validation(): void
    {
        $user = $this->actingAsRole(Role::Metreur);
        $project = Project::factory()->create();
        $other = Project::factory()->create();
        $level = $this->level($project);

        $response = $this->postJson("/api/v1/projects/{$project->id}/rooms", $this->roomPayload($level, [
            'projectId' => $other->id, 'recordedBy' => 'Quelqu’un d’autre', 'recordedAt' => '2020-01-01',
            'validatedAt' => '2020-01-01', 'id' => 'force-id',
        ]))->assertCreated();

        $response->assertJsonPath('data.projectId', $project->id)
            ->assertJsonPath('data.recordedBy', $user->name)
            ->assertJsonPath('data.recordedAt', LocalDate::today())
            ->assertJsonMissingPath('data.validatedAt');
        $this->assertNotSame('force-id', $response->json('data.id'));
    }

    public function test_creation_de_pieces_selon_les_droits(): void
    {
        $project = Project::factory()->create();
        $level = $this->level($project);

        foreach ([Role::Commercial, Role::Comptable, Role::Magasinier] as $role) {
            $this->actingAsRole($role);
            $this->postJson("/api/v1/projects/{$project->id}/rooms", $this->roomPayload($level))->assertStatus(403);
        }
        foreach ([Role::Admin, Role::Responsable, Role::Metreur] as $role) {
            $this->actingAsRole($role);
            $this->postJson("/api/v1/projects/{$project->id}/rooms", $this->roomPayload($level))->assertCreated();
        }
        $this->assertDatabaseCount('rooms', 3);
    }

    // ---------------------------------------------------------- Validation humaine

    public function test_le_metreur_ne_peut_ni_valider_ni_rejeter_une_mesure(): void
    {
        $this->actingAsRole(Role::Metreur);
        $project = Project::factory()->create();
        $level = $this->level($project);
        $room = $this->room($project, $level);

        foreach (['validee', 'rejetee'] as $status) {
            $this->postJson("/api/v1/projects/{$project->id}/rooms", $this->roomPayload($level, ['status' => $status]))->assertStatus(403);
            $this->putJson("/api/v1/rooms/{$room->id}", $this->roomPayload($level, ['status' => $status]))->assertStatus(403);
        }
        $this->assertSame('brouillon', $room->refresh()->status->value);
        // Il garde la main sur les états de travail.
        foreach (['calculee', 'a_verifier'] as $status) {
            $this->putJson("/api/v1/rooms/{$room->id}", $this->roomPayload($level, ['status' => $status]))->assertOk();
        }
    }

    public function test_le_responsable_valide_et_la_date_de_validation_est_posee(): void
    {
        $user = $this->actingAsRole(Role::Responsable);
        $project = Project::factory()->create();
        $level = $this->level($project);

        $id = $this->postJson("/api/v1/projects/{$project->id}/rooms", $this->roomPayload($level, ['status' => 'validee']))
            ->assertCreated()
            ->assertJsonPath('data.status', 'validee')
            ->assertJsonPath('data.validatedAt', LocalDate::today())
            ->json('data.id');

        $this->assertDatabaseHas('rooms', ['id' => $id, 'validated_by' => $user->id]);
    }

    public function test_une_mesure_validee_est_verrouillee_pour_le_metreur(): void
    {
        $project = Project::factory()->create();
        $level = $this->level($project);
        $room = $this->room($project, $level, ['status' => 'validee', 'validated_at' => now()]);

        $this->actingAsRole(Role::Metreur);
        $this->putJson("/api/v1/rooms/{$room->id}", $this->roomPayload($level, ['status' => 'validee', 'name' => 'Piraté']))->assertStatus(403);
        $this->putJson("/api/v1/rooms/{$room->id}", $this->roomPayload($level, ['status' => 'brouillon']))->assertStatus(403);
        $this->deleteJson("/api/v1/rooms/{$room->id}")->assertStatus(403);

        $this->assertDatabaseHas('rooms', ['id' => $room->id, 'name' => 'Séjour', 'status' => 'validee']);
    }

    public function test_le_responsable_peut_modifier_une_mesure_validee_sans_changer_la_date_de_validation(): void
    {
        $project = Project::factory()->create();
        $level = $this->level($project);
        $room = $this->room($project, $level, ['status' => 'validee', 'validated_at' => '2026-10-01 08:00:00']);

        $this->actingAsRole(Role::Responsable);
        $this->putJson("/api/v1/rooms/{$room->id}", $this->roomPayload($level, ['status' => 'validee', 'name' => 'Séjour agrandi']))
            ->assertOk()->assertJsonPath('data.name', 'Séjour agrandi');

        $this->assertDatabaseHas('rooms', ['id' => $room->id, 'validated_at' => '2026-10-01 08:00:00']);
    }

    public function test_repasser_une_mesure_a_verifier_efface_la_validation_et_le_journal_le_note(): void
    {
        $project = Project::factory()->create();
        $level = $this->level($project);
        $room = $this->room($project, $level, ['status' => 'validee', 'validated_at' => '2026-10-01 08:00:00']);

        $this->actingAsRole(Role::Responsable);
        $this->putJson("/api/v1/rooms/{$room->id}", $this->roomPayload($level, ['status' => 'a_verifier']))
            ->assertOk()
            ->assertJsonPath('data.status', 'a_verifier')
            ->assertJsonMissingPath('data.validatedAt');

        $this->assertDatabaseHas('rooms', ['id' => $room->id, 'validated_at' => null, 'validated_by' => null]);
        $this->assertDatabaseHas('audit_events', ['action' => 'mesure.statut']);
    }

    public function test_une_mesure_rejetee_n_est_pas_verrouillee(): void
    {
        $project = Project::factory()->create();
        $level = $this->level($project);
        $room = $this->room($project, $level, ['status' => 'rejetee']);

        $this->actingAsRole(Role::Metreur);
        // Reste « rejetée » : pas une nouvelle décision, donc permis ; il peut aussi la corriger.
        $this->putJson("/api/v1/rooms/{$room->id}", $this->roomPayload($level, ['status' => 'rejetee', 'length' => 5]))->assertOk();
        $this->putJson("/api/v1/rooms/{$room->id}", $this->roomPayload($level, ['status' => 'a_verifier', 'length' => 5]))->assertOk();
    }

    // ------------------------------------------------------- Modification / suppression

    public function test_modification_met_a_jour_l_auteur_et_la_date(): void
    {
        $project = Project::factory()->create();
        $level = $this->level($project);
        $room = $this->room($project, $level, ['recorded_by_name' => 'Ancien auteur', 'recorded_at' => '2026-01-01 08:00:00']);

        $user = $this->actingAsRole(Role::Metreur);
        $this->putJson("/api/v1/rooms/{$room->id}", $this->roomPayload($level, ['name' => 'Salon']))
            ->assertOk()
            ->assertJsonPath('data.name', 'Salon')
            ->assertJsonPath('data.recordedBy', $user->name)
            ->assertJsonPath('data.recordedAt', LocalDate::today());
        $this->assertDatabaseHas('audit_events', ['action' => 'piece.modifie']);
    }

    public function test_modification_demande_le_droit_de_modifier_le_metre(): void
    {
        $project = Project::factory()->create();
        $level = $this->level($project);
        $room = $this->room($project, $level);

        foreach ([Role::Commercial, Role::Comptable, Role::Magasinier] as $role) {
            $this->actingAsRole($role);
            $this->putJson("/api/v1/rooms/{$room->id}", $this->roomPayload($level))->assertStatus(403);
            $this->deleteJson("/api/v1/rooms/{$room->id}")->assertStatus(403);
        }
        $this->assertDatabaseHas('rooms', ['id' => $room->id, 'name' => 'Séjour']);
    }

    public function test_suppression_d_une_piece_non_validee(): void
    {
        $project = Project::factory()->create(['reference' => 'P-2026-654']);
        $room = $this->room($project, $this->level($project));

        $this->actingAsRole(Role::Metreur);
        $this->deleteJson("/api/v1/rooms/{$room->id}")->assertNoContent();

        $this->assertDatabaseMissing('rooms', ['id' => $room->id]);
        $this->assertDatabaseHas('audit_events', ['action' => 'piece.supprime', 'target' => 'P-2026-654']);
    }

    public function test_le_responsable_peut_supprimer_une_mesure_validee(): void
    {
        $project = Project::factory()->create();
        $room = $this->room($project, $this->level($project), ['status' => 'validee', 'validated_at' => now()]);

        $this->actingAsRole(Role::Responsable);
        $this->deleteJson("/api/v1/rooms/{$room->id}")->assertNoContent();
    }

    public function test_piece_inconnue_ou_mal_formee_donne_404(): void
    {
        $this->actingAsRole(Role::Admin);
        $project = Project::factory()->create();
        $level = $this->level($project);

        $this->putJson('/api/v1/rooms/00000000-0000-4000-8000-000000000000', $this->roomPayload($level))->assertStatus(404);
        $this->putJson('/api/v1/rooms/pas-un-uuid', $this->roomPayload($level))->assertStatus(404);
        $this->deleteJson('/api/v1/rooms/pas-un-uuid')->assertStatus(404);
    }

    public function test_un_compte_client_ne_peut_ni_lire_ni_supprimer_les_pieces_d_un_autre_client(): void
    {
        $own = Client::factory()->create();
        $project = Project::factory()->create();
        $room = $this->room($project, $this->level($project));
        $this->actingAsRole(Role::Client, $own->id);

        $this->deleteJson("/api/v1/rooms/{$room->id}")->assertStatus(404);
        $this->assertDatabaseHas('rooms', ['id' => $room->id]);
    }

    public function test_aucun_secret_n_est_journalise(): void
    {
        $this->actingAsRole(Role::Metreur);
        $project = Project::factory()->create();
        $level = $this->level($project);

        $this->postJson("/api/v1/projects/{$project->id}/rooms", $this->roomPayload($level, ['sourceNote' => 'note-confidentielle']))->assertCreated();

        foreach (AuditEvent::all() as $event) {
            $this->assertStringNotContainsString('note-confidentielle', $event->label.$event->target);
        }
    }
}
