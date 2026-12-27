<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Enums\Role;
use App\Models\AuditEvent;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\CreatesUsers;
use Tests\TestCase;

final class AuditEventsTest extends TestCase
{
    use CreatesUsers;
    use RefreshDatabase;

    private function event(string $action, string $at, ?int $userId = null, ?string $target = null): AuditEvent
    {
        return AuditEvent::query()->create([
            'user_id' => $userId, 'user_name' => 'Quelqu’un', 'action' => $action,
            'label' => 'Libellé '.$action, 'target' => $target, 'ip_address' => '10.0.0.1', 'created_at' => $at,
        ]);
    }

    public function test_seul_l_admin_consulte_le_journal(): void
    {
        $this->getJson('/api/v1/audit-events')->assertStatus(401);

        foreach ([Role::Responsable, Role::Metreur, Role::Commercial, Role::Comptable, Role::Magasinier, Role::Client] as $role) {
            $this->actingAsRole($role);
            $this->getJson('/api/v1/audit-events')->assertStatus(403);
        }

        $this->actingAsRole(Role::Admin);
        $this->getJson('/api/v1/audit-events')->assertOk();
    }

    public function test_les_plus_recents_d_abord_avec_la_forme_attendue(): void
    {
        $admin = $this->actingAsRole(Role::Admin);
        $this->event('a.ancien', '2026-11-01 08:00:00');
        $this->event('b.recent', '2026-11-20 08:00:00', $admin->id, 'cible');
        $this->event('c.milieu', '2026-11-10 08:00:00');

        $response = $this->getJson('/api/v1/audit-events')->assertOk();

        $this->assertSame(['b.recent', 'c.milieu', 'a.ancien'], $response->json('data.*.action'));
        $response->assertJsonPath('data.0.userId', (string) $admin->id)
            ->assertJsonPath('data.0.target', 'cible')
            ->assertJsonPath('data.0.userName', 'Quelqu’un')
            ->assertJsonMissingPath('data.1.userId')
            ->assertJsonMissingPath('data.1.target')
            ->assertJsonMissingPath('data.0.ip_address')
            ->assertJsonMissingPath('data.0.ipAddress');
        $this->assertNotNull($response->json('data.0.at'));
    }

    public function test_le_nombre_d_evenements_est_borne(): void
    {
        $this->actingAsRole(Role::Admin);
        foreach (range(1, 5) as $i) {
            $this->event("x.{$i}", "2026-11-0{$i} 08:00:00");
        }

        $this->getJson('/api/v1/audit-events?limit=2')->assertOk()->assertJsonCount(2, 'data');
        $this->getJson('/api/v1/audit-events?limit=0')->assertOk()->assertJsonCount(1, 'data');
        $this->getJson('/api/v1/audit-events?limit=100000')->assertOk()->assertJsonCount(5, 'data');
    }
}
