<?php

declare(strict_types=1);

namespace Tests\Unit;

use App\Enums\Unit;
use App\Support\Estimate\Money;
use App\Support\Estimate\RecipePricing;
use App\Support\Estimate\SubmissionCheck;
use App\Support\Estimate\Totals;
use OverflowException;
use PHPUnit\Framework\TestCase;

/**
 * Le serveur est la référence du calcul financier, mais le frontend en garde une copie pour l'aperçu. Ce test rejoue
 * les cas produits par le code TypeScript (frontend/verification/gen-estimate-vectors.ts → tests/Fixtures/
 * estimate_vectors.json) : si les deux calculs divergent un jour, il échoue. Pour renouveler le fichier :
 * « npx tsx verification/gen-estimate-vectors.ts » dans frontend/.
 */
final class EstimateVectorsTest extends TestCase
{
    /** @var array<string, mixed> */
    private static array $vectors = [];

    public static function setUpBeforeClass(): void
    {
        $json = file_get_contents(__DIR__.'/../Fixtures/estimate_vectors.json');
        self::$vectors = json_decode((string) $json, true, 512, JSON_THROW_ON_ERROR);
    }

    public function test_montants_de_ligne(): void
    {
        $this->assertNotEmpty(self::$vectors['lineAmounts']);
        foreach (self::$vectors['lineAmounts'] as [$quantity, $price, $expected]) {
            $this->assertSame($expected, Money::lineAmount((float) $quantity, (int) $price), "{$quantity} × {$price}");
        }
    }

    public function test_pourcentages(): void
    {
        $this->assertNotEmpty(self::$vectors['percents']);
        foreach (self::$vectors['percents'] as [$base, $rate, $expected]) {
            $this->assertSame($expected, Money::percentOf((int) $base, (float) $rate), "{$rate} % de {$base}");
        }
    }

    public function test_totaux_du_devis(): void
    {
        $this->assertNotEmpty(self::$vectors['totals']);
        foreach (self::$vectors['totals'] as $i => $case) {
            $got = Totals::compute($case['lines'], $case['params']);
            $want = $case['expected'];
            $this->assertSame($want['byCategory'], $got['byCategory'], "cas {$i} : catégories");
            foreach (['directCost', 'overhead', 'subtotalBeforeDiscount', 'discount', 'subtotalAfterDiscount', 'tax', 'total'] as $key) {
                $this->assertSame($want[$key], $got[$key], "cas {$i} : {$key}");
            }
        }
    }

    public function test_controles_avant_emission(): void
    {
        $this->assertNotEmpty(self::$vectors['checks']);
        foreach (self::$vectors['checks'] as $i => $case) {
            $lines = array_map(static fn (array $l): array => [
                'designation' => (string) $l['designation'],
                'quantity' => $l['quantity'],
                'unitPrice' => (int) $l['unitPrice'],
                'flag' => $l['flag'],
            ], $case['lines']);

            $this->assertSame($case['expected'], SubmissionCheck::problems($lines, $case['params'], $case['validUntil'], $case['today']), "cas {$i}");
        }
    }

    public function test_cout_des_recettes(): void
    {
        $this->assertNotEmpty(self::$vectors['recipes']);
        foreach (self::$vectors['recipes'] as $i => $case) {
            $materials = [];
            foreach ($case['materials'] as $id => $m) {
                $materials[$id] = [
                    'purchaseUnit' => Unit::from($m['purchaseUnit']),
                    'useUnit' => Unit::from($m['useUnit']),
                    'conversions' => $m['conversions'],
                    'prices' => $m['prices'],
                ];
            }

            $got = RecipePricing::cost($case['components'], $materials, $case['asOf']);
            $this->assertSame($case['expected']['total'], $got['total'], "recette {$i} : total");
            $this->assertSame($case['expected']['complete'], $got['complete'], "recette {$i} : complète");
            $this->assertSame($case['expected']['lines'], $got['lines'], "recette {$i} : lignes");
        }
    }

    // ------------------------------------------------- Propriétés que JavaScript ne peut pas garantir

    public function test_un_depassement_leve_une_exception_au_lieu_d_un_montant_faux(): void
    {
        $this->expectException(OverflowException::class);
        Money::lineAmount(10_000_000.0, 100_000_000_000);
    }

    public function test_une_somme_qui_depasse_la_capacite_est_refusee(): void
    {
        $this->expectException(OverflowException::class);
        Money::add(PHP_INT_MAX, 1);
    }

    public function test_montant_exact_au_dela_de_la_precision_des_flottants(): void
    {
        // 9 000 000,001 × 999 999 999 = 8999999991999999,999 : JavaScript perd des unités au-delà de 9 × 10^15, l'entier non.
        $this->assertSame(8999999992000000, Money::lineAmount(9_000_000.001, 999_999_999));
    }

    public function test_arrondi_demi_vers_le_haut_et_symetrique_pour_les_avoirs(): void
    {
        $this->assertSame(1, Money::lineAmount(0.5, 1));
        $this->assertSame(2, Money::lineAmount(1.5, 1));
        $this->assertSame(-1, Money::lineAmount(-0.5, 1));
        $this->assertSame(-2, Money::percentOf(-25, 7.5 + 0.5));
    }

    public function test_le_dernier_prix_saisi_a_date_egale_l_emporte(): void
    {
        $prices = [
            ['effectiveDate' => '2026-11-01', 'price' => 100],
            ['effectiveDate' => '2026-12-01', 'price' => 200],
            ['effectiveDate' => '2026-12-01', 'price' => 250],
            ['effectiveDate' => '2027-01-01', 'price' => 999],
        ];
        $this->assertSame(250, RecipePricing::currentPrice($prices, '2026-12-07')['price']);
        $this->assertNull(RecipePricing::currentPrice($prices, '2026-10-01'));
    }
}
