<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Enums\Role;
use App\Models\AuditEvent;
use App\Models\Level;
use App\Models\LevelPlan;
use App\Models\LevelPlanRevision;
use App\Models\Project;
use App\Models\Room;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Tests\Concerns\CreatesUsers;
use Tests\TestCase;

/**
 * Plan d'un niveau : droits, validation côté serveur, verrou optimiste, historique des révisions, métré recalculé par le
 * serveur, liens vers les pièces du niveau. Données fictives.
 */
final class PlanTest extends TestCase
{
    use CreatesUsers;
    use RefreshDatabase;

    private Project $project;

    private Level $level;

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo('2026-12-12 09:00:00');
        $this->project = Project::factory()->create(['reference' => 'P-2026-900']);
        $this->level = $this->makeLevel($this->project);
    }

    private function makeLevel(Project $project, int $position = 1): Level
    {
        return Level::unguarded(fn (): Level => Level::query()->create(['project_id' => $project->id, 'name' => 'Rez-de-chaussée', 'position' => $position]));
    }

    private function makeRoom(Project $project, Level $level): Room
    {
        return Room::unguarded(fn (): Room => Room::query()->create([
            'project_id' => $project->id, 'level_id' => $level->id, 'name' => 'Chambre', 'length' => 4, 'width' => 3.5, 'height' => 2.8,
            'openings' => [], 'source' => 'plan', 'status' => 'brouillon', 'recorded_by_name' => 'x', 'recorded_at' => now(),
        ]));
    }

    private function url(?Level $level = null, string $suffix = ''): string
    {
        return '/api/v1/levels/'.($level ?? $this->level)->id.'/plan'.$suffix;
    }

    /**
     * Une chambre de 4 × 3,5 m (face intérieure) entourée de quatre murs de 200 mm : 14 m², périmètre 15 m, murs bruts 42 m².
     *
     * @param  array<string, mixed>  $roomExtra
     * @return array<string, mixed>
     */
    private function doc(array $roomExtra = [], int $x = 0): array
    {
        return [
            'walls' => [
                ['id' => 'w1', 'a' => [$x - 100, -100], 'b' => [$x + 4100, -100], 'thickness' => 200, 'kind' => 'exterior'],
                ['id' => 'w2', 'a' => [$x + 4100, -100], 'b' => [$x + 4100, 3600], 'thickness' => 200, 'kind' => 'exterior'],
                ['id' => 'w3', 'a' => [$x + 4100, 3600], 'b' => [$x - 100, 3600], 'thickness' => 200, 'kind' => 'exterior'],
                ['id' => 'w4', 'a' => [$x - 100, 3600], 'b' => [$x - 100, -100], 'thickness' => 200, 'kind' => 'exterior'],
            ],
            'openings' => [['id' => 'o1', 'wallId' => 'w3', 'offset' => 1000, 'width' => 900, 'height' => 2100, 'sill' => 0, 'kind' => 'door']],
            'rooms' => [array_merge(['id' => 'r1', 'name' => 'Chambre 1', 'points' => [[$x, 0], [$x + 4000, 0], [$x + 4000, 3500], [$x, 3500]], 'height' => 2800], $roomExtra)],
        ];
    }

    /** @param  array<string, mixed>  $document */
    private function save(array $document, int $base = 0, ?Level $level = null, array $extra = []): \Illuminate\Testing\TestResponse
    {
        return $this->putJson($this->url($level), array_merge(['baseRevision' => $base, 'document' => $document], $extra));
    }

    // ---------------------------------------------------------------- Droits

    public function test_un_visiteur_non_connecte_est_refuse(): void
    {
        $this->getJson($this->url())->assertStatus(401);
        $this->putJson($this->url(), [])->assertStatus(401);
    }

    public function test_droits_par_profil(): void
    {
        foreach ([Role::Admin, Role::Responsable, Role::Metreur] as $role) {
            $this->actingAsRole($role);
            $base = (int) $this->getJson($this->url())->assertOk()->json('data.revision');
            $this->save($this->doc(), $base)->assertOk();
        }
        // Le commercial lit le métré, mais ne modifie pas.
        $this->actingAsRole(Role::Commercial);
        $this->getJson($this->url())->assertOk();
        $this->save($this->doc(), 3)->assertStatus(403);
        foreach ([Role::Comptable, Role::Magasinier] as $role) {
            $this->actingAsRole($role);
            $this->getJson($this->url())->assertStatus(403);
            $this->getJson($this->url(null, '/revisions'))->assertStatus(403);
            $this->save($this->doc(), 3)->assertStatus(403);
        }
        $this->assertSame(3, LevelPlan::query()->firstOrFail()->revision);
    }

    // --------------------------------------------------------------- Lecture

    public function test_un_niveau_sans_plan(): void
    {
        $this->actingAsRole(Role::Metreur);
        $this->getJson($this->url())->assertOk()->assertExactJson(['data' => ['exists' => false, 'revision' => 0, 'document' => null, 'metrics' => null]]);
        $this->getJson($this->url(null, '/revisions'))->assertOk()->assertExactJson(['data' => []]);
        $this->getJson('/api/v1/levels/pas-un-uuid/plan')->assertStatus(404);
        $this->getJson('/api/v1/levels/'.fake()->uuid().'/plan')->assertStatus(404);
    }

    // --------------------------------------------------------- Enregistrement

    public function test_premier_enregistrement_le_serveur_calcule_le_metre(): void
    {
        $this->actingAsRole(Role::Metreur);
        $data = $this->save($this->doc(), 0)->assertOk()->json('data');

        $this->assertTrue($data['exists']);
        $this->assertSame(1, $data['revision']);
        $this->assertNotSame('', $data['updatedBy']);
        $room = $data['metrics']['rooms'][0];
        $this->assertEquals(14.0, $room['areaM2']);
        $this->assertEquals(15.0, $room['perimeterM']);
        $this->assertEquals(42.0, $room['wallGrossM2']);
        $this->assertEquals(1.89, $room['openingsM2']);
        $this->assertEquals(40.11, $room['wallNetM2']);
        $this->assertEquals(39.2, $room['volumeM3']);
        $this->assertSame(0, $room['openEdges']);
        $this->assertSame(['doors' => 1, 'windows' => 0, 'others' => 0], $data['metrics']['openings']);
        $this->assertEquals(15.8, $data['metrics']['walls']['exteriorLengthM']);
        $this->assertTrue(AuditEvent::query()->where('action', 'plan.enregistre')->exists());

        // Relu tel quel.
        $this->getJson($this->url())->assertOk()->assertJsonPath('data.revision', 1)->assertJsonPath('data.document.rooms.0.name', 'Chambre 1');
    }

    public function test_le_navigateur_n_impose_ni_surface_ni_champ_inconnu(): void
    {
        $this->actingAsRole(Role::Metreur);
        $document = $this->doc();
        $document['metrics'] = ['totals' => ['areaM2' => 999]];
        $document['rooms'][0]['areaM2'] = 999;
        $document['walls'][0]['secret'] = 'x';
        $document['openings'][0]['areaM2'] = 5;
        $data = $this->save($document, 0)->assertOk()->json('data');

        $this->assertEquals(14.0, $data['metrics']['rooms'][0]['areaM2']);
        $stored = LevelPlan::query()->firstOrFail()->document;
        $this->assertSame(['walls', 'openings', 'rooms'], array_keys($stored));
        $this->assertArrayNotHasKey('areaM2', $stored['rooms'][0]);
        $this->assertArrayNotHasKey('secret', $stored['walls'][0]);
        $this->assertArrayNotHasKey('areaM2', $stored['openings'][0]);
    }

    public function test_un_plan_invalide_n_est_jamais_enregistre(): void
    {
        $this->actingAsRole(Role::Metreur);
        $bad = $this->doc();
        $bad['rooms'][0]['points'] = [[0, 0], [4000, 3500], [4000, 0], [0, 3500]];
        $bad['walls'][0]['thickness'] = 5;
        $bad['openings'][0]['offset'] = 99999;

        $response = $this->save($bad, 0)->assertStatus(422)->assertJsonValidationErrors('document');
        $errors = $response->json('errors.document');
        $this->assertContains('Mur w1 : épaisseur invalide (50 à 1000 mm).', $errors);
        $this->assertContains('Ouverture o1 : dépasse du mur w3.', $errors);
        $this->assertContains('Pièce r1 : polygone invalide (points confondus, côtés qui se croisent ou se superposent).', $errors);
        $this->assertSame(0, LevelPlan::query()->count());
        $this->assertSame(0, LevelPlanRevision::query()->count());
    }

    public function test_corps_de_requete_invalide(): void
    {
        $this->actingAsRole(Role::Metreur);
        $this->putJson($this->url(), ['document' => $this->doc()])->assertStatus(422)->assertJsonValidationErrors('baseRevision');
        $this->putJson($this->url(), ['baseRevision' => '0', 'document' => $this->doc()])->assertStatus(422)->assertJsonValidationErrors('baseRevision');
        $this->putJson($this->url(), ['baseRevision' => -1, 'document' => $this->doc()])->assertStatus(422)->assertJsonValidationErrors('baseRevision');
        $this->putJson($this->url(), ['baseRevision' => 0])->assertStatus(422)->assertJsonValidationErrors('document');
        $this->putJson($this->url(), ['baseRevision' => 0, 'document' => 'x'])->assertStatus(422)->assertJsonValidationErrors('document');
        $this->save($this->doc(), 0, null, ['note' => str_repeat('a', 191)])->assertStatus(422)->assertJsonValidationErrors('note');
        $this->assertSame(0, LevelPlan::query()->count());
    }

    public function test_un_nom_avec_espaces_ou_un_libelle_vide_ne_sont_pas_alteres_par_les_filtres_de_requete(): void
    {
        $this->actingAsRole(Role::Metreur);
        $document = $this->doc(['name' => '  Chambre parentale  ']);
        $document['openings'][0]['label'] = '';
        $this->save($document, 0)->assertOk();

        $stored = LevelPlan::query()->firstOrFail()->document;
        $this->assertSame('  Chambre parentale  ', $stored['rooms'][0]['name']);
        $this->assertSame('', $stored['openings'][0]['label']);
    }

    public function test_un_projet_archive_n_accepte_plus_de_plan(): void
    {
        $this->actingAsRole(Role::Metreur);
        $this->project->forceFill(['status' => 'archive'])->save();

        $this->save($this->doc(), 0)->assertStatus(422)->assertJsonValidationErrors('level');
        $this->assertSame(0, LevelPlan::query()->count());
    }

    // ------------------------------------------------- Verrou et historique

    public function test_verrou_optimiste_un_enregistrement_perime_est_refuse(): void
    {
        $this->actingAsRole(Role::Metreur);
        $this->save($this->doc(), 0)->assertOk();

        $this->actingAsRole(Role::Responsable);
        $stale = $this->save($this->doc(['name' => 'Écrasement']), 0)->assertStatus(409);
        $this->assertSame(1, $stale->json('currentRevision'));
        $this->assertStringContainsString('rechargez', $stale->json('message'));
        $this->assertSame('Chambre 1', LevelPlan::query()->firstOrFail()->document['rooms'][0]['name']);

        // Une révision d'avance n'est pas valable non plus.
        $this->save($this->doc(), 5)->assertStatus(409)->assertJsonPath('currentRevision', 1);
        $this->save($this->doc(['name' => 'Chambre 2']), 1)->assertOk()->assertJsonPath('data.revision', 2);
    }

    public function test_historique_consultation_et_restauration(): void
    {
        $this->actingAsRole(Role::Metreur);
        $this->save($this->doc(), 0, null, ['note' => 'Premier jet'])->assertOk();
        $this->save($this->doc(['name' => 'Chambre agrandie', 'points' => [[0, 0], [5000, 0], [5000, 3500], [0, 3500]]]), 1)->assertOk();

        $list = $this->getJson($this->url(null, '/revisions'))->assertOk()->json('data');
        $this->assertSame([2, 1], array_column($list, 'revision'));
        $this->assertSame('Premier jet', $list[1]['note']);
        $this->assertSame('2026-12-12', $list[0]['savedOn']);
        $this->assertNull($list[0]['note']);

        $old = $this->getJson($this->url(null, '/revisions/1'))->assertOk()->json('data');
        $this->assertEquals(14.0, $old['metrics']['rooms'][0]['areaM2']);
        $this->assertSame('Chambre 1', $old['document']['rooms'][0]['name']);
        $this->getJson($this->url())->assertJsonPath('data.metrics.rooms.0.areaM2', 17.5);

        // Restaurer = enregistrer l'ancien contenu comme nouvelle révision ; l'historique n'est jamais réécrit.
        $this->save($old['document'], 2, null, ['note' => 'Retour à la révision 1'])->assertOk()->assertJsonPath('data.revision', 3)->assertJsonPath('data.metrics.rooms.0.areaM2', 14);
        $this->assertSame([3, 2, 1], array_column($this->getJson($this->url(null, '/revisions'))->json('data'), 'revision'));

        $this->getJson($this->url(null, '/revisions/9'))->assertStatus(404);
        $this->getJson($this->url(null, '/revisions/abc'))->assertStatus(404);
    }

    public function test_une_revision_ne_se_modifie_pas(): void
    {
        $this->actingAsRole(Role::Metreur);
        $this->save($this->doc(), 0)->assertOk();
        $revision = LevelPlanRevision::query()->firstOrFail();

        $this->assertThrows(fn () => $revision->forceFill(['note' => 'trafiquée'])->save(), \LogicException::class);
    }

    public function test_l_historique_est_borne_a_100_revisions(): void
    {
        $this->actingAsRole(Role::Metreur);
        $this->save($this->doc(), 0)->assertOk();
        $plan = LevelPlan::query()->firstOrFail();
        $rows = [];
        for ($n = 2; $n <= 150; $n++) {
            $rows[] = ['id' => (string) Str::uuid(), 'level_plan_id' => $plan->id, 'revision' => $n, 'document' => json_encode($plan->document), 'saved_by_name' => 'x', 'saved_at' => now()];
        }
        DB::table('level_plan_revisions')->insert($rows);
        DB::table('level_plans')->where('id', $plan->id)->update(['revision' => 150]);

        $this->save($this->doc(), 150)->assertOk()->assertJsonPath('data.revision', 151);
        $revisions = LevelPlanRevision::query()->where('level_plan_id', $plan->id)->orderBy('revision')->pluck('revision')->all();
        $this->assertCount(100, $revisions);
        $this->assertSame(52, $revisions[0]);
        $this->assertSame(151, end($revisions));
    }

    // ------------------------------------------------------------ Pièces liées

    public function test_une_piece_liee_doit_appartenir_au_niveau(): void
    {
        $this->actingAsRole(Role::Metreur);
        $mine = $this->makeRoom($this->project, $this->level);
        $otherLevel = $this->makeLevel($this->project, 2);
        $foreign = $this->makeRoom($this->project, $otherLevel);

        $this->save($this->doc(['roomId' => $mine->id]), 0)->assertOk()->assertJsonPath('data.metrics.rooms.0.roomId', $mine->id);

        $this->save($this->doc(['roomId' => $foreign->id]), 1)->assertStatus(422)->assertJsonPath('errors.document.0', 'Pièce r1 : la pièce liée n’appartient pas à ce niveau.');
        $this->save($this->doc(['roomId' => fake()->uuid()]), 1)->assertStatus(422);
        $this->save($this->doc(['roomId' => 'pas-un-uuid']), 1)->assertStatus(422)->assertJsonPath('errors.document.0', 'Pièce r1 : lien vers une pièce du projet invalide.');
        $this->assertSame(1, LevelPlan::query()->firstOrFail()->revision);
    }

    public function test_un_plan_est_propre_a_son_niveau(): void
    {
        $this->actingAsRole(Role::Metreur);
        $other = $this->makeLevel($this->project, 2);
        $this->save($this->doc(), 0)->assertOk();

        $this->getJson($this->url($other))->assertOk()->assertJsonPath('data.exists', false);
        $this->save($this->doc(['name' => 'Étage']), 0, $other)->assertOk()->assertJsonPath('data.revision', 1);
        $this->assertSame(2, LevelPlan::query()->count());
    }

    public function test_le_plan_disparait_avec_son_niveau(): void
    {
        $this->actingAsRole(Role::Responsable);
        $this->save($this->doc(), 0)->assertOk();
        $this->assertSame(1, LevelPlanRevision::query()->count());

        $this->deleteJson('/api/v1/levels/'.$this->level->id)->assertNoContent();
        $this->assertSame(0, LevelPlan::query()->count());
        $this->assertSame(0, LevelPlanRevision::query()->count());
    }
}
