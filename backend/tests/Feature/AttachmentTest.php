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

/** Justificatifs de dépenses : droits et cycle complet. Les preuves de paiement suivent le même contrôleur. */
final class AttachmentTest extends TestCase
{
    use CreatesUsers;
    use RefreshDatabase;

    public function test_justificatif_de_depense(): void
    {
        Storage::fake('local');
        $client = new Client();
        $client->forceFill(['name' => 'Client Essai', 'type' => 'particulier', 'billing_address' => 'Antananarivo'])->save();
        $project = new Project();
        $project->forceFill([
            'name' => 'Maison essai', 'type' => 'construction_neuve', 'client_id' => $client->id,
            'site_address' => 'Antananarivo', 'reference' => 'P-2026-001', 'status' => ProjectStatus::Brouillon,
        ])->save();

        $this->actingAsRole(Role::Admin);
        $expense = $this->postJson("/api/v1/projects/{$project->id}/expenses", [
            'category' => 'materiaux', 'label' => 'Achat ciment', 'amount' => 200000, 'date' => '2026-12-01', 'state' => 'depense',
        ])->assertCreated()->json('data.id');
        $url = "/api/v1/expenses/{$expense}/files";

        $pdf = fn () => UploadedFile::fake()->createWithContent('facture.pdf', "%PDF-1.4\n%%EOF\n");
        $id = $this->post($url, ['file' => $pdf()], ['Accept' => 'application/json'])->assertCreated()->json('data.id');
        $this->getJson($url)->assertOk()->assertJsonCount(1, 'data');
        $this->get("{$url}/{$id}")->assertOk()->assertDownload('facture.pdf');

        // Un commercial n'a aucun droit sur les dépenses ; un client n'y accède jamais.
        $this->actingAsRole(Role::Commercial);
        $this->getJson($url)->assertForbidden();
        $this->actingAsRole(Role::Client, $client->id);
        $this->getJson($url)->assertForbidden();
        $this->actingAsRole(Role::Comptable);
        $this->getJson("/api/v1/payments/{$expense}/files")->assertNotFound();

        $this->deleteJson("{$url}/{$id}")->assertNoContent();
        $this->assertCount(0, Storage::disk('local')->allFiles());
    }
}
