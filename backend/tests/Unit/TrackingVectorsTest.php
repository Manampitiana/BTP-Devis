<?php

declare(strict_types=1);

namespace Tests\Unit;

use App\Support\Tracking\TrackingRules;
use PHPUnit\Framework\TestCase;

/**
 * Rejoue les cas produits par le code TypeScript du frontend (frontend/verification/gen-tracking-vectors.ts →
 * tests/Fixtures/tracking_vectors.json). Si le calcul du suivi diverge un jour, ce test échoue.
 */
final class TrackingVectorsTest extends TestCase
{
    /** @var array<string, mixed> */
    private static array $v = [];

    public static function setUpBeforeClass(): void
    {
        self::$v = json_decode((string) file_get_contents(__DIR__.'/../Fixtures/tracking_vectors.json'), true, 512, JSON_THROW_ON_ERROR);
    }

    public function test_pourcentages(): void
    {
        $this->assertNotEmpty(self::$v['percents']);
        foreach (self::$v['percents'] as [$part, $whole, $expected]) {
            $this->assertEquals($expected, TrackingRules::percent((int) $part, (int) $whole), "{$part} / {$whole}");
        }
    }

    public function test_suivi_projet_categories_lots_et_marges(): void
    {
        $this->assertNotEmpty(self::$v['cases']);
        foreach (self::$v['cases'] as $i => $c) {
            $b = $c['budget'];
            $e = $c['expenses'];
            $want = $c['expected'];

            $project = $b === null ? null : TrackingRules::project($b['directCost'], $e);
            $this->assertEquals($want['project'], $project, "cas {$i} : projet");
            $this->assertEquals($want['byCategory'], TrackingRules::byCategory($b['byCategory'] ?? null, $e), "cas {$i} : catégories");
            $this->assertEquals($want['byLot'], TrackingRules::byLot($b['sections'] ?? [], $e), "cas {$i} : lots");
            $this->assertEquals($want['margins'], TrackingRules::margins($b, $e), "cas {$i} : marges");
        }
    }

    public function test_seuil_d_alerte_et_etats(): void
    {
        $this->assertSame('ok', TrackingRules::state(1000, 899));
        $this->assertSame('proche', TrackingRules::state(1000, 900));
        $this->assertSame('ok', TrackingRules::state(1000, 0));
        $this->assertSame('depasse', TrackingRules::state(1000, 1001));
        $this->assertSame('hors_budget', TrackingRules::state(0, 1));
        $this->assertSame('ok', TrackingRules::state(0, 0));
    }
}
