<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Enums\ProjectStatus;
use App\Enums\Role;
use App\Models\Client;
use App\Models\Project;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Tests\Concerns\CreatesUsers;
use Tests\TestCase;

/** Fichiers joints : contrôle du contenu, stockage privé, droits. */
final class ProjectFileTest extends TestCase
{
    use CreatesUsers;
    use RefreshDatabase;

    private const PDF = "%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n";

    private function makeProject(): Project
    {
        $client = new Client();
        $client->forceFill(['name' => 'Client Essai', 'type' => 'particulier', 'billing_address' => 'Antananarivo'])->save();
        $project = new Project();
        $project->forceFill([
            'name' => 'Maison essai', 'type' => 'construction_neuve', 'client_id' => $client->id,
            'site_address' => 'Antananarivo', 'reference' => 'P-2026-001', 'status' => ProjectStatus::Brouillon,
        ])->save();

        return $project;
    }

    private function send(Project $project, UploadedFile $file): \Illuminate\Testing\TestResponse
    {
        return $this->post("/api/v1/projects/{$project->id}/files", ['file' => $file, 'category' => 'plan'], ['Accept' => 'application/json']);
    }

    public function test_ajout_telechargement_puis_suppression(): void
    {
        Storage::fake('local');
        $project = $this->makeProject();
        $this->actingAsRole(Role::Admin);

        $id = $this->send($project, UploadedFile::fake()->createWithContent('plan.pdf', self::PDF))
            ->assertCreated()->assertJsonPath('data.name', 'plan.pdf')->assertJsonMissingPath('data.path')->json('data.id');
        $this->assertCount(1, Storage::disk('local')->allFiles());
        $this->getJson("/api/v1/projects/{$project->id}/files")->assertOk()->assertJsonCount(1, 'data');
        $this->get("/api/v1/projects/{$project->id}/files/{$id}")->assertOk()->assertDownload('plan.pdf');

        $this->deleteJson("/api/v1/projects/{$project->id}/files/{$id}")->assertNoContent();
        $this->assertCount(0, Storage::disk('local')->allFiles());
    }

    public function test_contenu_interdit_ou_trop_lourd_refuse(): void
    {
        Storage::fake('local');
        $project = $this->makeProject();
        $this->actingAsRole(Role::Admin);

        // Fichier réel : les faux fichiers de test tirent leur type du nom, pas du contenu.
        $script = (string) tempnam(sys_get_temp_dir(), 'btp');
        file_put_contents($script, '<?php echo 1;');
        $this->send($project, new UploadedFile($script, 'plan.pdf', 'application/pdf', null, true))->assertStatus(422);
        $this->send($project, UploadedFile::fake()->createWithContent('plan.php', self::PDF))->assertStatus(422);
        $this->send($project, UploadedFile::fake()->create('gros.pdf', 10241, 'application/pdf'))->assertStatus(422);
        $this->assertCount(0, Storage::disk('local')->allFiles());
    }

    public function test_droits_lecture_seule_et_compte_client(): void
    {
        Storage::fake('local');
        $project = $this->makeProject();

        $this->actingAsRole(Role::Commercial);
        $this->getJson("/api/v1/projects/{$project->id}/files")->assertOk();
        $this->send($project, UploadedFile::fake()->createWithContent('plan.pdf', self::PDF))->assertForbidden();

        $this->actingAsRole(Role::Client, $project->client_id);
        $this->getJson("/api/v1/projects/{$project->id}/files")->assertForbidden();
    }
}
