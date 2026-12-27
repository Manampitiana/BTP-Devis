<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Enums\Role;
use App\Models\MetreLine;
use App\Models\Room;
use App\Models\WorkItem;
use App\Support\Metre\MetreCalculator;
use Database\Seeders\DatabaseSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\CreatesUsers;
use Tests\TestCase;

/**
 * Les identifiants de démonstration doivent rester identiques à ceux du frontend (src/services/metre.ts),
 * et chaque instantané doit être celui que le serveur calcule vraiment pour les pièces de démonstration.
 */
final class DemoMetreSeederTest extends TestCase
{
    use CreatesUsers;
    use RefreshDatabase;

    public function test_les_lignes_de_demonstration_ont_les_identifiants_du_frontend(): void
    {
        $this->seed(DatabaseSeeder::class);

        $this->assertSame(4, MetreLine::query()->count());

        $line = MetreLine::query()->findOrFail('d3ac0000-0000-4000-8000-000000000002');
        $this->assertSame('d3a20000-0000-4000-8000-000000000001', $line->project_id);
        $this->assertSame('d3a90000-0000-4000-8000-000000000004', $line->work_item_id);
        $this->assertSame('d3a40000-0000-4000-8000-000000000001', $line->room_id);
        $this->assertSame('room_wall_area', $line->method->value);
        $this->assertSame(57.95, $line->quantity);
    }

    public function test_chaque_instantane_est_celui_que_le_serveur_calculerait(): void
    {
        $this->seed(DatabaseSeeder::class);
        $calculator = new MetreCalculator();

        foreach (MetreLine::query()->with(['room', 'workItem'])->orderBy('created_at')->get() as $line) {
            $computed = $calculator->compute($line->method, $line->inputs, $line->workItem->unit, $line->room, $line->workItem->structural);

            $this->assertSame($line->result['value'], $computed['result']['value'], $line->id);
            $this->assertSame($line->result['unit'], $computed['result']['unit'], $line->id);
            $this->assertSame($line->result['formula'], $computed['result']['formula'], $line->id);
            $this->assertSame($line->result['status'], $computed['result']['status'], $line->id);
            $this->assertEquals($line->result['params'], $computed['result']['params'], $line->id);
            $this->assertSame($line->status->value, MetreCalculator::initialStatus($computed['result']), $line->id);
        }
    }

    public function test_les_pieces_et_les_ouvrages_cites_existent(): void
    {
        $this->seed(DatabaseSeeder::class);

        foreach (MetreLine::query()->get() as $line) {
            $this->assertTrue(WorkItem::query()->whereKey($line->work_item_id)->exists());
            if ($line->room_id !== null) {
                $this->assertTrue(Room::query()->whereKey($line->room_id)->where('project_id', $line->project_id)->exists());
            }
        }
    }

    public function test_le_seeder_peut_etre_relance_sans_doublon(): void
    {
        $this->seed(DatabaseSeeder::class);
        $this->seed(DatabaseSeeder::class);

        $this->assertSame(4, MetreLine::query()->count());
    }

    public function test_l_api_renvoie_les_quatre_lignes_dans_l_ordre(): void
    {
        $this->seed(DatabaseSeeder::class);
        $this->actingAsRole(Role::Responsable);

        $lines = $this->getJson('/api/v1/projects/d3a20000-0000-4000-8000-000000000001/metre-lines')->assertOk()->assertJsonCount(4, 'data');

        $this->assertSame(
            array_map(static fn (int $n): string => sprintf('d3ac0000-0000-4000-8000-%012d', $n), [1, 2, 3, 4]),
            $lines->json('data.*.id'),
        );
        $lines->assertJsonPath('data.3.method', 'manual')
            ->assertJsonPath('data.3.note', 'Estimation provisoire, à confirmer sur plan.')
            ->assertJsonPath('data.0.inputs', []);
    }
}
