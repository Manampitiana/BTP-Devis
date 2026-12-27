<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Enums\Role;
use App\Models\Client;
use App\Models\Project;
use App\Support\LocalDate;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\Concerns\CreatesUsers;
use Tests\TestCase;

final class ProjectsTest extends TestCase
{
    use CreatesUsers;
    use RefreshDatabase;

    /**
     * @param  array<string, mixed>  $override
     * @return array<string, mixed>
     */
    private function payload(Client $client, array $override = []): array
    {
        return array_merge([
            'name' => 'Maison test',
            'type' => 'construction_neuve',
            'clientId' => $client->id,
            'siteAddress' => 'Lot 5, Antsirabe',
            'surfaceM2' => 120,
            'levels' => 2,
            'plannedStart' => '2026-12-01',
            'plannedEnd' => '2027-03-01',
            'manager' => 'Njaka Rabe',
        ], $override);
    }

    public function test_un_visiteur_non_connecte_est_refuse(): void
    {
        $this->getJson('/api/v1/projects')->assertStatus(401);
        $this->postJson('/api/v1/projects', [])->assertStatus(401);
    }

    public function test_seuls_admin_et_responsable_creent_un_projet(): void
    {
        $client = Client::factory()->create();

        foreach ([Role::Admin, Role::Responsable] as $role) {
            $this->actingAsRole($role);
            $this->postJson('/api/v1/projects', $this->payload($client))->assertCreated();
        }
        foreach ([Role::Metreur, Role::Commercial, Role::Comptable, Role::Magasinier] as $role) {
            $this->actingAsRole($role);
            $this->postJson('/api/v1/projects', $this->payload($client))->assertStatus(403);
        }
        $this->actingAsRole(Role::Client, $client->id);
        $this->postJson('/api/v1/projects', $this->payload($client))->assertStatus(403);

        $this->assertSame(2, Project::query()->count());
    }

    public function test_le_refus_precede_la_validation(): void
    {
        $this->actingAsRole(Role::Metreur);

        $this->postJson('/api/v1/projects', [])->assertStatus(403);
    }

    public function test_la_reference_est_attribuee_par_le_serveur_dans_l_ordre(): void
    {
        $this->actingAsRole(Role::Responsable);
        $client = Client::factory()->create();
        $year = LocalDate::year();

        $first = $this->postJson('/api/v1/projects', $this->payload($client))->assertCreated()->json('data.reference');
        $second = $this->postJson('/api/v1/projects', $this->payload($client, ['reference' => 'P-1999-999']))->assertCreated()->json('data.reference');

        $this->assertSame(sprintf('P-%d-001', $year), $first);
        $this->assertSame(sprintf('P-%d-002', $year), $second);
    }

    public function test_la_numerotation_reprend_apres_le_dernier_numero_connu(): void
    {
        $this->actingAsRole(Role::Responsable);
        $client = Client::factory()->create();
        DB::table('project_sequences')->insert(['year' => LocalDate::year(), 'last_number' => 41]);

        $this->postJson('/api/v1/projects', $this->payload($client))
            ->assertCreated()
            ->assertJsonPath('data.reference', sprintf('P-%d-042', LocalDate::year()));
    }

    public function test_une_creation_en_echec_ne_consomme_pas_de_numero(): void
    {
        $this->actingAsRole(Role::Responsable);
        $client = Client::factory()->create();

        $this->postJson('/api/v1/projects', $this->payload($client, ['name' => 'A']))->assertStatus(422);
        $this->postJson('/api/v1/projects', $this->payload($client))
            ->assertCreated()
            ->assertJsonPath('data.reference', sprintf('P-%d-001', LocalDate::year()));
    }

    public function test_forme_de_la_reponse_champs_facultatifs_absents(): void
    {
        $this->actingAsRole(Role::Responsable);
        $client = Client::factory()->create();

        $this->postJson('/api/v1/projects', [
            'name' => 'Minimal', 'type' => 'renovation', 'clientId' => $client->id, 'siteAddress' => 'Tanambao',
        ])
            ->assertCreated()
            ->assertJsonPath('data.status', 'brouillon')
            ->assertJsonPath('data.isDemo', false)
            ->assertJsonPath('data.clientId', $client->id)
            ->assertJsonMissingPath('data.description')
            ->assertJsonMissingPath('data.surfaceM2')
            ->assertJsonMissingPath('data.levels')
            ->assertJsonMissingPath('data.manager')
            ->assertJsonMissingPath('data.plannedStart')
            ->assertJsonMissingPath('data.actualStart');
    }

    public function test_les_champs_numeriques_et_dates_reviennent_dans_le_format_du_frontend(): void
    {
        $this->actingAsRole(Role::Responsable);
        $client = Client::factory()->create();

        $this->postJson('/api/v1/projects', $this->payload($client, ['surfaceM2' => 140.5]))
            ->assertCreated()
            ->assertJsonPath('data.surfaceM2', 140.5)
            ->assertJsonPath('data.levels', 2)
            ->assertJsonPath('data.plannedStart', '2026-12-01')
            ->assertJsonPath('data.plannedEnd', '2027-03-01')
            ->assertJsonPath('data.createdAt', LocalDate::today());
    }

    public function test_validation_des_champs(): void
    {
        $this->actingAsRole(Role::Responsable);
        $client = Client::factory()->create();

        $this->postJson('/api/v1/projects', $this->payload($client, [
            'name' => 'AB', 'type' => 'autre', 'siteAddress' => 'X', 'surfaceM2' => 100001, 'levels' => 0,
        ]))
            ->assertStatus(422)
            ->assertJsonValidationErrors(['name', 'type', 'siteAddress', 'surfaceM2', 'levels']);

        $this->postJson('/api/v1/projects', $this->payload($client, ['levels' => 2.5]))->assertStatus(422)->assertJsonValidationErrors(['levels']);
        $this->postJson('/api/v1/projects', $this->payload($client, ['surfaceM2' => 0]))->assertStatus(422)->assertJsonValidationErrors(['surfaceM2']);
        $this->postJson('/api/v1/projects', $this->payload($client, ['plannedStart' => '01/12/2026']))->assertStatus(422)->assertJsonValidationErrors(['plannedStart']);
    }

    public function test_la_fin_ne_peut_pas_preceder_le_debut(): void
    {
        $this->actingAsRole(Role::Responsable);
        $client = Client::factory()->create();

        $this->postJson('/api/v1/projects', $this->payload($client, ['plannedStart' => '2027-03-01', 'plannedEnd' => '2026-12-01']))
            ->assertStatus(422)
            ->assertJsonValidationErrors(['plannedEnd']);
        $this->postJson('/api/v1/projects', $this->payload($client, ['plannedStart' => '2026-12-01', 'plannedEnd' => '2026-12-01']))->assertCreated();
        $this->postJson('/api/v1/projects', $this->payload($client, ['plannedStart' => null, 'plannedEnd' => '2026-12-01']))->assertCreated();
    }

    public function test_le_client_doit_exister_et_ne_pas_etre_archive(): void
    {
        $this->actingAsRole(Role::Responsable);
        $archived = Client::factory()->create();
        $archived->forceFill(['archived' => true])->save();
        $client = Client::factory()->create();

        $this->postJson('/api/v1/projects', $this->payload($client, ['clientId' => '00000000-0000-4000-8000-000000000000']))
            ->assertStatus(422)->assertJsonValidationErrors(['clientId']);
        $this->postJson('/api/v1/projects', $this->payload($client, ['clientId' => 'pas-un-uuid']))
            ->assertStatus(422)->assertJsonValidationErrors(['clientId']);
        $this->postJson('/api/v1/projects', $this->payload($archived))
            ->assertStatus(422)->assertJsonValidationErrors(['clientId']);
    }

    public function test_un_projet_reste_modifiable_si_son_client_est_archive_mais_pas_reaffectable_a_un_archive(): void
    {
        $this->actingAsRole(Role::Responsable);
        $client = Client::factory()->create();
        $other = Client::factory()->create();
        $project = Project::factory()->forClient($client)->create();
        $client->forceFill(['archived' => true])->save();
        $other->forceFill(['archived' => true])->save();

        $this->putJson("/api/v1/projects/{$project->id}", $this->payload($client, ['name' => 'Nouveau nom']))
            ->assertOk()->assertJsonPath('data.name', 'Nouveau nom');
        $this->putJson("/api/v1/projects/{$project->id}", $this->payload($other))
            ->assertStatus(422)->assertJsonValidationErrors(['clientId']);
    }

    public function test_une_requete_ne_peut_forcer_ni_reference_ni_statut_ni_dates_reelles_ni_demo(): void
    {
        $this->actingAsRole(Role::Responsable);
        $client = Client::factory()->create();

        $response = $this->postJson('/api/v1/projects', $this->payload($client, [
            'reference' => 'P-1999-001', 'status' => 'termine', 'isDemo' => true,
            'actualStart' => '2020-01-01', 'actualEnd' => '2020-02-01', 'id' => 'force-id',
        ]))->assertCreated();

        $response->assertJsonPath('data.status', 'brouillon')
            ->assertJsonPath('data.isDemo', false)
            ->assertJsonMissingPath('data.actualStart')
            ->assertJsonMissingPath('data.actualEnd');
        $this->assertNotSame('P-1999-001', $response->json('data.reference'));
        $this->assertNotSame('force-id', $response->json('data.id'));
    }

    public function test_modification_ne_change_ni_reference_ni_statut(): void
    {
        $this->actingAsRole(Role::Responsable);
        $client = Client::factory()->create();
        $project = Project::factory()->forClient($client)->create(['reference' => 'P-2026-777', 'status' => 'etude']);

        $this->putJson("/api/v1/projects/{$project->id}", $this->payload($client, ['reference' => 'P-1', 'status' => 'termine', 'name' => 'Renommé']))
            ->assertOk()
            ->assertJsonPath('data.reference', 'P-2026-777')
            ->assertJsonPath('data.status', 'etude')
            ->assertJsonPath('data.name', 'Renommé');
        $this->assertDatabaseHas('audit_events', ['action' => 'projet.modifie']);
    }

    public function test_une_modification_peut_vider_les_champs_facultatifs(): void
    {
        $this->actingAsRole(Role::Responsable);
        $client = Client::factory()->create();
        $project = Project::factory()->forClient($client)->create();

        $this->putJson("/api/v1/projects/{$project->id}", $this->payload($client))->assertOk()->assertJsonPath('data.levels', 2);
        $this->putJson("/api/v1/projects/{$project->id}", [
            'name' => 'Sans options', 'type' => 'extension', 'clientId' => $client->id, 'siteAddress' => 'Ailleurs',
        ])
            ->assertOk()
            ->assertJsonMissingPath('data.levels')
            ->assertJsonMissingPath('data.surfaceM2')
            ->assertJsonMissingPath('data.manager');
    }

    public function test_le_metreur_peut_modifier_mais_pas_le_commercial(): void
    {
        $client = Client::factory()->create();
        $project = Project::factory()->forClient($client)->create();

        $this->actingAsRole(Role::Metreur);
        $this->putJson("/api/v1/projects/{$project->id}", $this->payload($client))->assertOk();

        foreach ([Role::Commercial, Role::Comptable, Role::Magasinier] as $role) {
            $this->actingAsRole($role);
            $this->putJson("/api/v1/projects/{$project->id}", $this->payload($client))->assertStatus(403);
        }
    }

    public function test_les_dates_reelles_suivent_le_statut(): void
    {
        $this->actingAsRole(Role::Metreur);
        $project = Project::factory()->create();
        $today = LocalDate::today();

        $this->patchJson("/api/v1/projects/{$project->id}/status", ['status' => 'en_cours'])
            ->assertOk()
            ->assertJsonPath('data.status', 'en_cours')
            ->assertJsonPath('data.actualStart', $today)
            ->assertJsonMissingPath('data.actualEnd');

        $this->patchJson("/api/v1/projects/{$project->id}/status", ['status' => 'termine'])
            ->assertOk()
            ->assertJsonPath('data.actualStart', $today)
            ->assertJsonPath('data.actualEnd', $today);

        // Le projet repart : la fin réelle est effacée, le début est conservé.
        $this->patchJson("/api/v1/projects/{$project->id}/status", ['status' => 'en_cours'])
            ->assertOk()
            ->assertJsonPath('data.actualStart', $today)
            ->assertJsonMissingPath('data.actualEnd');
    }

    public function test_un_debut_reel_deja_pose_n_est_pas_ecrase(): void
    {
        $this->actingAsRole(Role::Metreur);
        $project = Project::factory()->create(['actual_start' => '2026-10-05', 'status' => 'etude']);

        $this->patchJson("/api/v1/projects/{$project->id}/status", ['status' => 'en_cours'])
            ->assertOk()
            ->assertJsonPath('data.actualStart', '2026-10-05');
    }

    public function test_un_projet_non_demarre_n_a_pas_de_dates_reelles(): void
    {
        $this->actingAsRole(Role::Metreur);
        $project = Project::factory()->create();

        $this->patchJson("/api/v1/projects/{$project->id}/status", ['status' => 'etude'])
            ->assertOk()
            ->assertJsonMissingPath('data.actualStart')
            ->assertJsonMissingPath('data.actualEnd');
    }

    public function test_passer_a_valide_demande_le_droit_de_valider(): void
    {
        $project = Project::factory()->create();

        $this->actingAsRole(Role::Metreur);
        $this->patchJson("/api/v1/projects/{$project->id}/status", ['status' => 'valide'])->assertStatus(403);
        $this->patchJson("/api/v1/projects/{$project->id}/status", ['status' => 'etude'])->assertOk();

        $this->actingAsRole(Role::Responsable);
        $this->patchJson("/api/v1/projects/{$project->id}/status", ['status' => 'valide'])->assertOk()->assertJsonPath('data.status', 'valide');
    }

    public function test_les_profils_sans_droit_de_modifier_ne_changent_pas_le_statut(): void
    {
        $client = Client::factory()->create();
        $project = Project::factory()->forClient($client)->create();

        foreach ([Role::Commercial, Role::Comptable, Role::Magasinier] as $role) {
            $this->actingAsRole($role);
            $this->patchJson("/api/v1/projects/{$project->id}/status", ['status' => 'etude'])->assertStatus(403);
        }
        $this->actingAsRole(Role::Client, $client->id);
        $this->patchJson("/api/v1/projects/{$project->id}/status", ['status' => 'etude'])->assertStatus(403);

        $this->assertSame('brouillon', $project->refresh()->status->value);
    }

    public function test_statut_inconnu_ou_absent_refuse(): void
    {
        $this->actingAsRole(Role::Responsable);
        $project = Project::factory()->create();

        $this->patchJson("/api/v1/projects/{$project->id}/status", ['status' => 'inconnu'])->assertStatus(422)->assertJsonValidationErrors(['status']);
        $this->patchJson("/api/v1/projects/{$project->id}/status", [])->assertStatus(422)->assertJsonValidationErrors(['status']);
    }

    public function test_le_journal_note_seulement_les_vrais_changements_de_statut(): void
    {
        $this->actingAsRole(Role::Responsable);
        $project = Project::factory()->create(['reference' => 'P-2026-555']);

        $this->patchJson("/api/v1/projects/{$project->id}/status", ['status' => 'etude'])->assertOk();
        $this->patchJson("/api/v1/projects/{$project->id}/status", ['status' => 'etude'])->assertOk();

        $this->assertSame(1, \App\Models\AuditEvent::query()->where('action', 'projet.statut')->count());
        $this->assertDatabaseHas('audit_events', ['action' => 'projet.statut', 'target' => 'P-2026-555']);
    }

    public function test_liste_filtres_recherche_et_tri(): void
    {
        $this->actingAsRole(Role::Commercial);
        $a = Client::factory()->create();
        $b = Client::factory()->create();
        Project::factory()->forClient($a)->create(['reference' => 'P-2025-100', 'name' => 'Ancien chantier']);
        Project::factory()->forClient($a)->create(['reference' => 'P-2026-009', 'name' => 'Rénovation Tanambao', 'status' => 'etude']);
        Project::factory()->forClient($b)->create(['reference' => 'P-2026-010', 'name' => 'Clôture', 'site_address' => 'Ankorondrano']);
        Project::factory()->forClient($b)->create(['reference' => 'P-2026-011', 'name' => 'Archivé', 'status' => 'archive']);

        $refs = $this->getJson('/api/v1/projects')->assertOk()->json('data.*.reference');
        $this->assertSame(['P-2026-010', 'P-2026-009', 'P-2025-100'], $refs);

        $this->getJson('/api/v1/projects?includeArchived=true')->assertJsonCount(4, 'data');
        $this->getJson('/api/v1/projects?status=etude')->assertJsonCount(1, 'data');
        $this->getJson("/api/v1/projects?clientId={$b->id}")->assertJsonCount(1, 'data');
        // Sans tenir compte des accents ni de la casse ; sur le nom, la référence et l'adresse.
        $this->getJson('/api/v1/projects?search=renovation')->assertJsonCount(1, 'data');
        $this->getJson('/api/v1/projects?search=ANKORONDRANO')->assertJsonCount(1, 'data');
        $this->getJson('/api/v1/projects?search=2026-009')->assertJsonCount(1, 'data');
        $this->getJson('/api/v1/projects?search=%25')->assertJsonCount(0, 'data');
        // Un statut inconnu est ignoré, jamais une erreur SQL.
        $this->getJson('/api/v1/projects?status=nimporte')->assertOk()->assertJsonCount(3, 'data');
    }

    public function test_les_numeros_superieurs_a_999_restent_dans_l_ordre(): void
    {
        $this->actingAsRole(Role::Commercial);
        Project::factory()->create(['reference' => 'P-2026-999']);
        Project::factory()->create(['reference' => 'P-2026-1000']);

        $this->assertSame(['P-2026-1000', 'P-2026-999'], $this->getJson('/api/v1/projects')->json('data.*.reference'));
    }

    public function test_le_magasinier_ne_voit_pas_les_projets(): void
    {
        $project = Project::factory()->create();
        $this->actingAsRole(Role::Magasinier);

        $this->getJson('/api/v1/projects')->assertStatus(403);
        $this->getJson("/api/v1/projects/{$project->id}")->assertStatus(403);
    }

    public function test_le_compte_client_ne_voit_que_les_projets_de_son_client(): void
    {
        $own = Client::factory()->create();
        $other = Client::factory()->create();
        $mine = Project::factory()->forClient($own)->create(['name' => 'Le mien']);
        $theirs = Project::factory()->forClient($other)->create(['name' => 'Celui d’un autre']);
        $this->actingAsRole(Role::Client, $own->id);

        $this->getJson('/api/v1/projects')->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $mine->id);
        $this->getJson("/api/v1/projects?clientId={$other->id}")->assertOk()->assertJsonCount(0, 'data');
        $this->getJson("/api/v1/projects/{$mine->id}")->assertOk();
        $this->getJson("/api/v1/projects/{$theirs->id}")->assertStatus(404);
    }

    public function test_un_compte_client_sans_rattachement_ne_voit_aucun_projet(): void
    {
        Project::factory()->create();
        $this->actingAsRole(Role::Client, null);

        $this->getJson('/api/v1/projects')->assertOk()->assertJsonCount(0, 'data');
    }

    public function test_identifiant_inconnu_ou_mal_forme_donne_404(): void
    {
        $this->actingAsRole(Role::Admin);
        $client = Client::factory()->create();

        $this->getJson('/api/v1/projects/00000000-0000-4000-8000-000000000000')->assertStatus(404);
        $this->getJson('/api/v1/projects/pas-un-uuid')->assertStatus(404);
        $this->putJson('/api/v1/projects/pas-un-uuid', $this->payload($client))->assertStatus(404);
        $this->patchJson('/api/v1/projects/pas-un-uuid/status', ['status' => 'etude'])->assertStatus(404);
    }

    public function test_il_n_existe_aucune_route_de_suppression_et_le_modele_refuse(): void
    {
        $this->actingAsRole(Role::Admin);
        $project = Project::factory()->create();

        $this->deleteJson("/api/v1/projects/{$project->id}")->assertStatus(405);
        $this->assertFalse($project->delete());
        $this->assertDatabaseHas('projects', ['id' => $project->id]);
    }

    public function test_la_date_de_creation_est_celle_de_madagascar(): void
    {
        $this->actingAsRole(Role::Commercial);
        // 22 h 30 UTC le 26 novembre = 1 h 30 le 27 novembre à Antananarivo.
        $project = Project::factory()->create(['created_at' => '2026-11-26 22:30:00']);

        $this->getJson("/api/v1/projects/{$project->id}")->assertOk()->assertJsonPath('data.createdAt', '2026-11-27');
    }
}
