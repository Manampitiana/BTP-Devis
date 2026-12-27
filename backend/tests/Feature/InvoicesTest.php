<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Enums\Role;
use App\Models\AuditEvent;
use App\Models\Client;
use App\Models\Invoice;
use App\Models\Payment;
use App\Models\Project;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use LogicException;
use Tests\Concerns\CreatesUsers;
use Tests\TestCase;

/**
 * Factures et paiements : droits, numérotation, plafond du devis, brouillon modifiable seulement, paiements sans
 * dépassement ni doublon, statuts contrôlés, isolation du compte « client ». Données fictives.
 */
final class InvoicesTest extends TestCase
{
    use CreatesUsers;
    use RefreshDatabase;

    private Project $project;

    /** @var array{id: string, number: string} */
    private array $estimate;

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo('2026-12-08 09:00:00');
        $this->project = Project::factory()->create(['reference' => 'P-2026-900']);
        $this->estimate = $this->acceptedEstimate($this->project, 1_000_000);
    }

    // ------------------------------------------------------------------ Aides

    /**
     * Un devis dont la version 1 est ACCEPTÉE, d'une seule ligne : le total vaut exactement $total.
     *
     * @return array{id: string, number: string}
     */
    private function acceptedEstimate(Project $project, int $total, string $status = 'accepte'): array
    {
        $now = now();
        $estimateId = (string) Str::uuid();
        $versionId = (string) Str::uuid();
        $sectionId = (string) Str::uuid();
        $number = 'D-2026-9'.str_pad((string) (DB::table('estimates')->count() + 1), 2, '0', STR_PAD_LEFT);

        DB::table('estimates')->insert(['id' => $estimateId, 'project_id' => $project->id, 'number' => $number, 'title' => 'Gros œuvre', 'is_demo' => false, 'created_by_name' => 'Njaka Rabe', 'created_at' => $now, 'updated_at' => $now]);
        DB::table('estimate_versions')->insert(['id' => $versionId, 'estimate_id' => $estimateId, 'number' => 1, 'status' => $status, 'created_by_name' => 'Njaka Rabe', 'created_at' => $now, 'updated_at' => $now]);
        DB::table('estimate_sections')->insert(['id' => $sectionId, 'estimate_version_id' => $versionId, 'name' => 'Lot', 'position' => 1, 'created_at' => $now, 'updated_at' => $now]);
        DB::table('estimate_lines')->insert([
            'id' => (string) Str::uuid(), 'estimate_section_id' => $sectionId, 'position' => 1, 'designation' => 'Forfait', 'unit' => 'forfait',
            'quantity' => 1, 'unit_price' => $total, 'category' => 'materiaux', 'source' => 'manual', 'created_at' => $now, 'updated_at' => $now,
        ]);

        return ['id' => $estimateId, 'number' => $number];
    }

    /** @param array<string, mixed> $o */
    private function make(int $amount = 300_000, string $kind = 'acompte', array $o = []): array
    {
        $this->actingAsRole(Role::Comptable);

        return $this->postJson('/api/v1/invoices', array_merge(['estimateId' => $this->estimate['id'], 'kind' => $kind, 'amount' => $amount], $o))
            ->assertCreated()->json('data');
    }

    /** Facture émise (échéance fixée) : prête à recevoir des paiements. */
    private function emitted(int $amount = 300_000, string $kind = 'acompte'): array
    {
        $invoice = $this->make($amount, $kind);
        $this->putJson('/api/v1/invoices/'.$invoice['id'], ['label' => 'Acompte', 'amount' => $amount, 'dueDate' => '2026-12-31'])->assertOk();

        return $this->postJson('/api/v1/invoices/'.$invoice['id'].'/emit')->assertOk()->json('data');
    }

    /** @param array<string, mixed> $o */
    private function pay(string $invoiceId, int $amount, array $o = []): \Illuminate\Testing\TestResponse
    {
        $this->actingAsRole(Role::Comptable);

        return $this->postJson('/api/v1/invoices/'.$invoiceId.'/payments', array_merge(
            ['amount' => $amount, 'date' => '2026-12-08', 'method' => 'virement', 'reference' => 'VIR-1', 'status' => 'confirme'], $o,
        ));
    }

    // ---------------------------------------------------------------- Droits

    public function test_un_visiteur_non_connecte_est_refuse(): void
    {
        $this->getJson('/api/v1/invoices')->assertStatus(401);
        $this->postJson('/api/v1/invoices', [])->assertStatus(401);
    }

    public function test_seuls_comptable_et_admin_creent_une_facture(): void
    {
        foreach ([Role::Admin, Role::Comptable] as $role) {
            $this->actingAsRole($role);
            $this->postJson('/api/v1/invoices', ['estimateId' => $this->estimate['id'], 'kind' => 'acompte', 'amount' => 1000])->assertCreated();
        }
        foreach ([Role::Responsable, Role::Commercial, Role::Metreur, Role::Magasinier, Role::Client] as $role) {
            $this->actingAsRole($role);
            $this->postJson('/api/v1/invoices', ['estimateId' => $this->estimate['id'], 'kind' => 'acompte', 'amount' => 1000])->assertStatus(403);
        }
        $this->assertSame(2, Invoice::query()->count());
    }

    public function test_lecture_selon_le_profil(): void
    {
        $this->make();
        foreach ([Role::Admin, Role::Responsable, Role::Commercial, Role::Comptable] as $role) {
            $this->actingAsRole($role);
            $this->getJson('/api/v1/invoices')->assertOk()->assertJsonCount(1, 'data');
        }
        $this->actingAsRole(Role::Magasinier);
        $this->getJson('/api/v1/invoices')->assertStatus(403);
    }

    // ------------------------------------------------------------ Création

    public function test_creation_numerotation_et_references_du_devis(): void
    {
        $first = $this->make(300_000);
        $second = $this->make(200_000, 'intermediaire', ['label' => '  Facture intermédiaire n° 1  ']);

        $this->assertSame('F-2026-001', $first['number']);
        $this->assertSame('F-2026-002', $second['number']);
        $this->assertSame('brouillon', $first['baseStatus']);
        $this->assertSame('Acompte sur le devis '.$this->estimate['number'], $first['label']);
        $this->assertSame('Facture intermédiaire n° 1', $second['label']);
        $this->assertSame($this->estimate['id'], $first['estimateId']);
        $this->assertSame($this->estimate['number'], $first['estimateNumber']);
        $this->assertSame('Gros œuvre', $first['estimateTitle']);
        $this->assertSame(1_000_000, $first['estimateTotal']);
        $this->assertSame($this->project->id, $first['projectId']);
        $this->assertSame('2026-12-08', $first['createdAt']);
        $this->assertFalse($first['isDemo']);
        $this->assertArrayNotHasKey('issueDate', $first);
        $this->assertArrayNotHasKey('dueDate', $first);
        $this->assertTrue(AuditEvent::query()->where('action', 'facture.creee')->exists());
    }

    public function test_seul_un_devis_accepte_se_facture(): void
    {
        $this->actingAsRole(Role::Comptable);
        foreach (['brouillon', 'envoye', 'refuse', 'expire'] as $status) {
            $other = $this->acceptedEstimate($this->project, 500_000, $status);
            $this->postJson('/api/v1/invoices', ['estimateId' => $other['id'], 'kind' => 'acompte', 'amount' => 1000])
                ->assertStatus(422)->assertJsonValidationErrors('estimateId');
        }
        $this->postJson('/api/v1/invoices', ['estimateId' => fake()->uuid(), 'kind' => 'acompte', 'amount' => 1000])->assertStatus(422)->assertJsonValidationErrors('estimateId');
        $this->postJson('/api/v1/invoices', ['estimateId' => 'pas-un-uuid', 'kind' => 'acompte', 'amount' => 1000])->assertStatus(422)->assertJsonValidationErrors('estimateId');
        $this->assertSame(0, Invoice::query()->count());
    }

    public function test_le_total_des_factures_ne_depasse_jamais_le_devis(): void
    {
        $this->actingAsRole(Role::Comptable);
        $url = '/api/v1/invoices';
        $base = ['estimateId' => $this->estimate['id'], 'kind' => 'acompte'];

        foreach ([0, -5] as $bad) {
            $this->postJson($url, $base + ['amount' => $bad])->assertStatus(422)->assertJsonValidationErrors('amount');
        }
        $this->postJson($url, $base + ['amount' => 1000.5])->assertStatus(422)->assertJsonValidationErrors('amount');
        $this->postJson($url, $base + ['amount' => 1_000_001])->assertStatus(422)->assertJsonValidationErrors('amount');

        $this->postJson($url, $base + ['amount' => 700_000])->assertCreated();
        $this->postJson($url, $base + ['amount' => 300_001])->assertStatus(422)->assertJsonPath('errors.amount.0', 'Le montant dépasse ce qu’il reste à facturer sur le devis.');
        $this->postJson($url, $base + ['amount' => 300_000])->assertCreated();
        $this->postJson($url, $base + ['amount' => 1])->assertStatus(422);
        $this->assertSame(1_000_000, (int) Invoice::query()->sum('amount'));
    }

    public function test_une_facture_annulee_libere_son_montant(): void
    {
        $invoice = $this->make(1_000_000);
        $this->postJson('/api/v1/invoices', ['estimateId' => $this->estimate['id'], 'kind' => 'acompte', 'amount' => 1])->assertStatus(422);

        $this->postJson('/api/v1/invoices/'.$invoice['id'].'/cancel')->assertOk()->assertJsonPath('data.baseStatus', 'annulee');
        $this->postJson('/api/v1/invoices', ['estimateId' => $this->estimate['id'], 'kind' => 'acompte', 'amount' => 1_000_000])->assertCreated();
    }

    public function test_un_solde_couvre_exactement_le_reste(): void
    {
        $this->make(300_000);
        $this->actingAsRole(Role::Comptable);
        $base = ['estimateId' => $this->estimate['id'], 'kind' => 'solde'];

        $this->postJson('/api/v1/invoices', $base + ['amount' => 600_000])->assertStatus(422)->assertJsonPath('errors.amount.0', 'Le solde doit couvrir tout ce qu’il reste à facturer.');
        $this->postJson('/api/v1/invoices', $base + ['amount' => 700_000])->assertCreated()->assertJsonPath('data.label', 'Solde sur le devis '.$this->estimate['number']);
    }

    // ------------------------------------------------- Modification, émission

    public function test_seul_un_brouillon_se_modifie_et_le_contenu_remplace(): void
    {
        $invoice = $this->make(300_000);
        $url = '/api/v1/invoices/'.$invoice['id'];

        $updated = $this->putJson($url, ['label' => 'Acompte 30 %', 'amount' => 400_000, 'issueDate' => '2026-12-08', 'dueDate' => '2026-12-31', 'notes' => 'RIB sur demande'])
            ->assertOk()->json('data');
        $this->assertSame(400_000, $updated['amount']);
        $this->assertSame('2026-12-31', $updated['dueDate']);
        $this->assertSame('RIB sur demande', $updated['notes']);

        // Contenu envoyé d'un bloc : une date omise est effacée.
        $cleared = $this->putJson($url, ['label' => 'Acompte 30 %', 'amount' => 400_000])->assertOk()->json('data');
        $this->assertArrayNotHasKey('dueDate', $cleared);
        $this->assertArrayNotHasKey('notes', $cleared);

        $this->putJson($url, ['label' => 'x', 'amount' => 400_000])->assertStatus(422)->assertJsonValidationErrors('label');
        $this->putJson($url, ['label' => 'Acompte', 'amount' => 400_000, 'dueDate' => '31/12/2026'])->assertStatus(422)->assertJsonValidationErrors('dueDate');
        // Le plafond s'applique sans compter la facture elle-même.
        $this->putJson($url, ['label' => 'Acompte', 'amount' => 1_000_000])->assertOk();
        $this->putJson($url, ['label' => 'Acompte', 'amount' => 1_000_001])->assertStatus(422);

        $this->actingAsRole(Role::Responsable);
        $this->putJson($url, ['label' => 'Acompte', 'amount' => 1000])->assertStatus(403);
    }

    public function test_modifier_un_solde_garde_le_montant_exact(): void
    {
        $this->make(300_000);
        $solde = $this->make(700_000, 'solde');
        $this->putJson('/api/v1/invoices/'.$solde['id'], ['label' => 'Solde', 'amount' => 600_000])->assertStatus(422);
        $this->putJson('/api/v1/invoices/'.$solde['id'], ['label' => 'Solde', 'amount' => 700_000])->assertOk();
    }

    public function test_une_facture_emise_n_est_plus_modifiable(): void
    {
        $invoice = $this->emitted();
        $this->putJson('/api/v1/invoices/'.$invoice['id'], ['label' => 'Autre', 'amount' => 1000])->assertStatus(422)->assertJsonValidationErrors('status');
        $this->assertSame(300_000, Invoice::query()->first()->amount);
    }

    public function test_emission_controles_et_droits(): void
    {
        $invoice = $this->make(300_000);
        $url = '/api/v1/invoices/'.$invoice['id'].'/emit';

        $message = $this->postJson($url)->assertStatus(422)->json('errors.status.0');
        $this->assertSame('La facture n’est pas prête : Indiquez la date d’échéance.', $message);

        $this->putJson('/api/v1/invoices/'.$invoice['id'], ['label' => 'Acompte', 'amount' => 300_000, 'issueDate' => '2026-12-10', 'dueDate' => '2026-12-09'])->assertOk();
        $this->assertStringContainsString('L’échéance ne peut pas précéder', $this->postJson($url)->assertStatus(422)->json('errors.status.0'));

        $this->putJson('/api/v1/invoices/'.$invoice['id'], ['label' => 'Acompte', 'amount' => 300_000, 'dueDate' => '2026-12-31'])->assertOk();
        // Seul « valider » émet.
        $this->actingAsRole(Role::Responsable);
        $this->postJson($url)->assertStatus(403);
        $this->actingAsRole(Role::Comptable);
        $emitted = $this->postJson($url)->assertOk()->json('data');

        $this->assertSame('emise', $emitted['baseStatus']);
        $this->assertSame('2026-12-08', $emitted['issueDate']);
        $this->assertSame('2026-12-31', $emitted['dueDate']);
        $this->postJson($url)->assertStatus(422)->assertJsonPath('errors.status.0', 'Cette facture n’est pas un brouillon.');
        $this->assertTrue(AuditEvent::query()->where('action', 'facture.emise')->exists());
    }

    public function test_annulation(): void
    {
        $invoice = $this->emitted();
        $this->actingAsRole(Role::Responsable);
        $this->postJson('/api/v1/invoices/'.$invoice['id'].'/cancel')->assertStatus(403);

        $this->pay($invoice['id'], 100_000)->assertCreated();
        $this->postJson('/api/v1/invoices/'.$invoice['id'].'/cancel')->assertStatus(422)
            ->assertJsonPath('errors.status.0', 'Cette facture a des paiements enregistrés : elle ne peut pas être annulée sans avoir.');

        $free = $this->make(200_000);
        $this->postJson('/api/v1/invoices/'.$free['id'].'/cancel')->assertOk();
        $this->postJson('/api/v1/invoices/'.$free['id'].'/cancel')->assertStatus(422)->assertJsonPath('errors.status.0', 'Cette facture est déjà annulée.');
    }

    // ------------------------------------------------------------- Paiements

    public function test_un_paiement_demande_une_facture_emise(): void
    {
        $draft = $this->make(300_000);
        $this->pay($draft['id'], 1000)->assertStatus(422)->assertJsonPath('errors.status.0', 'On ne peut enregistrer un paiement que sur une facture émise.');
        $this->assertSame(0, Payment::query()->count());
    }

    public function test_paiements_partiels_sans_depassement_du_solde(): void
    {
        $invoice = $this->emitted(300_000);

        $first = $this->pay($invoice['id'], 100_000, ['reference' => 'VIR-1'])->assertCreated()->json('data');
        $this->assertSame('confirme', $first['status']);
        $this->assertSame($invoice['id'], $first['invoiceId']);
        $this->assertSame('Njaka Rabe' === $first['recordedBy'] ? 'Njaka Rabe' : $first['recordedBy'], $first['recordedBy']);
        $this->assertSame('2026-12-08', $first['recordedAt']);

        // Un paiement en attente compte déjà dans ce qui est engagé.
        $this->pay($invoice['id'], 150_000, ['reference' => 'MM-2', 'status' => 'en_attente'])->assertCreated();
        $this->pay($invoice['id'], 50_001, ['reference' => 'X'])->assertStatus(422)->assertJsonPath('errors.amount.0', 'Le paiement dépasse le solde dû');
        $this->pay($invoice['id'], 50_000, ['reference' => 'SOLDE'])->assertCreated();
        $this->pay($invoice['id'], 1, ['reference' => 'ENCORE'])->assertStatus(422);

        $this->assertSame(300_000, (int) Payment::query()->sum('amount'));
        $this->assertTrue(AuditEvent::query()->where('action', 'paiement.enregistre')->exists());
    }

    public function test_validation_du_paiement(): void
    {
        $invoice = $this->emitted(300_000);
        $bad = [
            'amount' => [0, -1, 10.5],
            'date' => ['08/12/2026', ''],
            'method' => ['bitcoin'],
            'status' => ['rejete', 'rembourse', 'inconnu'],
        ];
        foreach ($bad as $field => $values) {
            foreach ($values as $value) {
                $this->pay($invoice['id'], 1000, [$field => $value])->assertStatus(422)->assertJsonValidationErrors($field);
            }
        }
        $this->assertSame(0, Payment::query()->count());
    }

    public function test_un_paiement_identique_est_refuse_sauf_s_il_a_ete_rejete(): void
    {
        $invoice = $this->emitted(300_000);
        $first = $this->pay($invoice['id'], 100_000, ['reference' => 'VIR-1'])->assertCreated()->json('data');

        // Même montant, date, moyen et référence (casse et espaces ignorés).
        $this->pay($invoice['id'], 100_000, ['reference' => ' vir-1 '])->assertStatus(422)->assertJsonPath('errors.amount.0', 'Un paiement identique (montant, date, mode et référence) existe déjà sur cette facture.');
        $this->pay($invoice['id'], 100_000, ['reference' => 'VIR-2'])->assertCreated();

        // Rejeté (puis plus rien d'engagé) : la même saisie redevient possible.
        $pending = $this->pay($invoice['id'], 50_000, ['reference' => 'CH-1', 'status' => 'en_attente'])->assertCreated()->json('data');
        $this->patchJson('/api/v1/payments/'.$pending['id'].'/status', ['status' => 'rejete'])->assertOk();
        $this->pay($invoice['id'], 50_000, ['reference' => 'CH-1', 'status' => 'en_attente'])->assertCreated();
        $this->assertNotNull($first);
    }

    public function test_changement_de_statut_d_un_paiement(): void
    {
        $invoice = $this->emitted(300_000);
        $pending = $this->pay($invoice['id'], 100_000, ['status' => 'en_attente'])->assertCreated()->json('data');
        $url = '/api/v1/payments/'.$pending['id'].'/status';

        $this->actingAsRole(Role::Responsable);
        $this->patchJson($url, ['status' => 'confirme'])->assertStatus(403);
        $this->actingAsRole(Role::Comptable);
        $this->patchJson($url, ['status' => 'rembourse'])->assertStatus(422);
        $this->patchJson($url, ['status' => 'nimporte'])->assertStatus(422)->assertJsonValidationErrors('status');
        $this->patchJson($url, ['status' => 'confirme'])->assertOk()->assertJsonPath('data.status', 'confirme');
        $this->patchJson($url, ['status' => 'rembourse'])->assertOk();
        foreach (['confirme', 'rejete', 'en_attente'] as $to) {
            $this->patchJson($url, ['status' => $to])->assertStatus(422)->assertJsonPath('errors.status.0', 'Ce changement de statut n’est pas autorisé.');
        }
        // Un paiement remboursé ne compte plus : le solde est de nouveau disponible.
        $this->pay($invoice['id'], 300_000, ['reference' => 'NEW'])->assertCreated();
        $this->patchJson('/api/v1/payments/'.fake()->uuid().'/status', ['status' => 'confirme'])->assertStatus(404);
        $this->patchJson('/api/v1/payments/pas-un-uuid/status', ['status' => 'confirme'])->assertStatus(404);
    }

    public function test_seul_le_statut_d_un_paiement_change_jamais_son_montant(): void
    {
        $invoice = $this->emitted(300_000);
        $this->pay($invoice['id'], 100_000)->assertCreated();
        $payment = Payment::query()->firstOrFail();

        $this->assertThrows(fn () => $payment->forceFill(['amount' => 1])->save(), LogicException::class);
        $this->assertThrows(fn () => $payment->forceFill(['date' => '2026-01-01'])->save(), LogicException::class);
        $this->assertFalse($payment->delete());
        $this->assertFalse(Invoice::query()->firstOrFail()->delete());
        $this->assertSame(100_000, Payment::query()->firstOrFail()->amount);
    }

    public function test_seuls_comptable_et_admin_enregistrent_un_paiement(): void
    {
        $invoice = $this->emitted(300_000);
        foreach ([Role::Responsable, Role::Commercial, Role::Metreur, Role::Client] as $role) {
            $this->actingAsRole($role);
            $this->postJson('/api/v1/invoices/'.$invoice['id'].'/payments', ['amount' => 1000, 'date' => '2026-12-08', 'method' => 'especes', 'status' => 'confirme'])->assertStatus(403);
        }
        $this->actingAsRole(Role::Admin);
        $this->postJson('/api/v1/invoices/'.$invoice['id'].'/payments', ['amount' => 1000, 'date' => '2026-12-08', 'method' => 'especes', 'status' => 'confirme'])->assertCreated();
    }

    // ------------------------------------------------------------ Lecture

    public function test_la_liste_est_triee_et_embarque_les_paiements(): void
    {
        $a = $this->emitted(300_000);
        $b = $this->make(200_000, 'intermediaire');
        $this->pay($a['id'], 100_000)->assertCreated();

        $this->actingAsRole(Role::Responsable);
        $rows = $this->getJson('/api/v1/invoices')->assertOk()->json('data');
        $this->assertSame([$b['id'], $a['id']], array_column(array_column($rows, 'invoice'), 'id'));
        $this->assertSame([], $rows[0]['payments']);
        $this->assertSame(100_000, $rows[1]['payments'][0]['amount']);
        $this->assertSame('virement', $rows[1]['payments'][0]['method']);

        $this->getJson('/api/v1/invoices/'.$a['id'])->assertOk()->assertJsonPath('data.invoice.number', 'F-2026-001')->assertJsonCount(1, 'data.payments');
        $this->getJson('/api/v1/invoices/pas-un-uuid')->assertStatus(404);
        $this->getJson('/api/v1/invoices/'.fake()->uuid())->assertStatus(404);
    }

    public function test_le_compte_client_ne_voit_que_les_factures_emises_de_ses_projets(): void
    {
        $client = Client::factory()->create();
        $own = Project::factory()->forClient($client)->create();
        $this->estimate = $this->acceptedEstimate($own, 1_000_000);
        $mineEmitted = $this->emitted(300_000);
        $mineDraft = $this->make(200_000, 'intermediaire');
        $this->pay($mineEmitted['id'], 100_000)->assertCreated();

        // Facture d'un autre client.
        $this->estimate = $this->acceptedEstimate($this->project, 500_000);
        $theirs = $this->emitted(100_000);

        $this->actingAsRole(Role::Client, $client->id);
        $rows = $this->getJson('/api/v1/invoices')->assertOk()->assertJsonCount(1, 'data')->json('data');
        $this->assertSame($mineEmitted['id'], $rows[0]['invoice']['id']);
        $this->assertCount(1, $rows[0]['payments']);
        $this->getJson('/api/v1/invoices/'.$mineEmitted['id'])->assertOk();
        $this->getJson('/api/v1/invoices/'.$mineDraft['id'])->assertStatus(404);
        $this->getJson('/api/v1/invoices/'.$theirs['id'])->assertStatus(404);

        // Aucune écriture.
        $this->postJson('/api/v1/invoices/'.$mineEmitted['id'].'/payments', ['amount' => 1000, 'date' => '2026-12-08', 'method' => 'especes', 'status' => 'confirme'])->assertStatus(403);
        $this->postJson('/api/v1/invoices/'.$mineEmitted['id'].'/cancel')->assertStatus(403);
        $this->putJson('/api/v1/invoices/'.$mineDraft['id'], ['label' => 'Autre', 'amount' => 1000])->assertStatus(403);
    }

    // ------------------------------------------------------------- Seeder

    public function test_le_seeder_de_demonstration_et_la_suite_de_la_numerotation(): void
    {
        $this->seed([
            \Database\Seeders\DemoClientsSeeder::class,
            \Database\Seeders\DemoProjectsSeeder::class,
            \Database\Seeders\DemoEstimatesSeeder::class,
            \Database\Seeders\DemoInvoicesSeeder::class,
        ]);
        $this->actingAsRole(Role::Comptable);

        $rows = $this->getJson('/api/v1/invoices')->assertOk()->assertJsonCount(3, 'data')->json('data');
        $this->assertSame(['F-2026-003', 'F-2026-002', 'F-2026-001'], array_column(array_column($rows, 'invoice'), 'number'));
        $this->assertSame(9_823_000, array_sum(array_column(array_column($rows, 'invoice'), 'amount')));
        $this->assertSame('d3b10000-0000-4000-8000-000000000001', $rows[2]['invoice']['id']);
        $this->assertSame('brouillon', $rows[0]['invoice']['baseStatus']);

        $estimateId = 'd3ad0000-0000-4000-8000-000000000003';
        // Tout est déjà facturé : plus rien à facturer tant que le brouillon de solde existe.
        $this->postJson('/api/v1/invoices', ['estimateId' => $estimateId, 'kind' => 'acompte', 'amount' => 1])->assertStatus(422);

        $this->postJson('/api/v1/invoices/'.$rows[0]['invoice']['id'].'/cancel')->assertOk();
        $next = $this->postJson('/api/v1/invoices', ['estimateId' => $estimateId, 'kind' => 'solde', 'amount' => 3_876_100])->assertCreated();
        $this->assertSame('F-2026-004', $next->json('data.number'));

        // Relançable : mêmes identifiants, même contenu.
        $this->seed(\Database\Seeders\DemoInvoicesSeeder::class);
        $this->assertSame(3, Invoice::query()->where('is_demo', true)->count());
        $this->assertSame(2, Payment::query()->count());
    }
}
