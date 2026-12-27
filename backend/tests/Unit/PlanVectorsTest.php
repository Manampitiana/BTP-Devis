<?php

declare(strict_types=1);

namespace Tests\Unit;

use App\Support\Plan\PlanRules;
use PHPUnit\Framework\TestCase;

/**
 * Rejoue les cas produits par le code TypeScript du frontend (frontend/verification/gen-plan-vectors.ts →
 * tests/Fixtures/plan_vectors.json) : validation (mêmes messages), métré à partir du plan et géométrie. Si le serveur et
 * l'interface divergent un jour, ce test échoue.
 */
final class PlanVectorsTest extends TestCase
{
    /** @var array<string, mixed> */
    private static array $v = [];

    public static function setUpBeforeClass(): void
    {
        self::$v = json_decode((string) file_get_contents(__DIR__.'/../Fixtures/plan_vectors.json'), true, 512, JSON_THROW_ON_ERROR);
    }

    public function test_validation_memes_messages(): void
    {
        $this->assertGreaterThan(200, count(self::$v['validations']));
        $valid = 0;
        foreach (self::$v['validations'] as $i => $case) {
            $this->assertSame($case['expected'], PlanRules::validate($case['doc']), "cas {$i}");
            $valid += $case['expected'] === [] ? 1 : 0;
        }
        $this->assertGreaterThan(50, $valid, 'le jeu doit contenir des plans valides');
        $this->assertGreaterThan(100, count(self::$v['validations']) - $valid, 'et des plans invalides');
    }

    public function test_metre_a_partir_du_plan(): void
    {
        $this->assertNotEmpty(self::$v['metrics']);
        foreach (self::$v['metrics'] as $i => $case) {
            $this->assertEquals($case['expected'], PlanRules::metrics($case['doc']), "plan {$i}");
        }
    }

    public function test_polygones_simples(): void
    {
        foreach (self::$v['polys'] as $i => $case) {
            $this->assertSame($case['simple'], PlanRules::isSimplePolygon($case['points']), "polygone {$i}");
        }
    }

    public function test_chevauchement_de_pieces(): void
    {
        foreach (self::$v['overlaps'] as $i => $case) {
            $this->assertSame($case['expected'], PlanRules::roomsOverlap($case['a'], $case['b']), "paire {$i}");
        }
    }

    public function test_point_dans_un_polygone(): void
    {
        foreach (self::$v['inside'] as $i => $case) {
            $this->assertSame($case['expected'], PlanRules::pointInPolygon($case['pt'], $case['poly']), "point {$i}");
        }
    }
}
