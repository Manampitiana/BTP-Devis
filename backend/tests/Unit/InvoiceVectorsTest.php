<?php

declare(strict_types=1);

namespace Tests\Unit;

use App\Enums\PaymentStatus;
use App\Support\Invoice\InvoiceRules;
use PHPUnit\Framework\TestCase;

/**
 * Rejoue les cas produits par le code TypeScript du frontend (frontend/verification/gen-invoice-vectors.ts →
 * tests/Fixtures/invoice_vectors.json). Si les deux calculs divergent un jour, ce test échoue.
 */
final class InvoiceVectorsTest extends TestCase
{
    /** @var array<string, mixed> */
    private static array $v = [];

    public static function setUpBeforeClass(): void
    {
        self::$v = json_decode((string) file_get_contents(__DIR__.'/../Fixtures/invoice_vectors.json'), true, 512, JSON_THROW_ON_ERROR);
    }

    public function test_statut_d_une_facture(): void
    {
        $this->assertNotEmpty(self::$v['statuses']);
        foreach (self::$v['statuses'] as $i => $c) {
            $this->assertSame($c['expected'], InvoiceRules::status($c['baseStatus'], $c['amount'], $c['dueDate'], $c['payments'], $c['today']), "cas {$i}");
        }
    }

    public function test_montants_confirme_et_engage(): void
    {
        foreach (self::$v['paid'] as $i => $c) {
            $this->assertSame($c['confirmed'], InvoiceRules::confirmedPaid($c['payments']), "confirmé {$i}");
            $this->assertSame($c['committed'], InvoiceRules::committedPaid($c['payments']), "engagé {$i}");
        }
    }

    public function test_doublons_de_paiement(): void
    {
        $this->assertNotEmpty(self::$v['duplicates']);
        foreach (self::$v['duplicates'] as $i => $c) {
            $this->assertSame($c['expected'], InvoiceRules::hasDuplicate($c['payments'], $c['candidate']), "cas {$i}");
        }
    }

    public function test_montant_d_une_facture(): void
    {
        foreach (self::$v['amounts'] as $i => $c) {
            $this->assertSame($c['expected'], InvoiceRules::amountError($c['amount'], $c['remaining']), "cas {$i}");
        }
    }

    public function test_acceptation_d_un_paiement(): void
    {
        foreach (self::$v['paymentChecks'] as $i => $c) {
            $this->assertSame($c['expected'], InvoiceRules::paymentError($c['total'], $c['already'], $c['amount']), "cas {$i}");
        }
    }

    public function test_controles_avant_emission(): void
    {
        $this->assertNotEmpty(self::$v['emits']);
        foreach (self::$v['emits'] as $i => $c) {
            $this->assertSame($c['expected'], InvoiceRules::problemsBeforeEmit($c['amount'], $c['label'], $c['issueDate'], $c['dueDate']), "cas {$i}");
        }
    }

    public function test_transitions_de_paiement(): void
    {
        foreach (self::$v['transitions'] as $from => $targets) {
            $got = array_map(static fn (PaymentStatus $s): string => $s->value, PaymentStatus::from($from)->transitions());
            $this->assertSame($targets, $got, $from);
        }
    }
}
