<?php

declare(strict_types=1);

namespace Tests\Unit;

use App\Support\LocalDate;
use Illuminate\Support\Carbon;
use Tests\TestCase;

/**
 * Les horodatages sont en UTC ; les dates « civiles » sont celles de Madagascar (UTC+3, sans heure d'été).
 */
final class LocalDateTest extends TestCase
{
    public function test_apres_21h_utc_on_est_deja_le_lendemain_a_antananarivo(): void
    {
        $this->assertSame('2026-11-27', LocalDate::of(Carbon::parse('2026-11-26 22:30:00', 'UTC')));
        $this->assertSame('2026-11-27', LocalDate::of(Carbon::parse('2026-11-26 21:00:00', 'UTC')));
    }

    public function test_avant_21h_utc_on_est_encore_le_meme_jour(): void
    {
        $this->assertSame('2026-11-26', LocalDate::of(Carbon::parse('2026-11-26 20:59:00', 'UTC')));
        $this->assertSame('2026-11-26', LocalDate::of(Carbon::parse('2026-11-26 00:00:00', 'UTC')));
    }

    public function test_le_changement_d_annee_suit_le_fuseau_local(): void
    {
        $this->assertSame('2027-01-01', LocalDate::of(Carbon::parse('2026-12-31 21:30:00', 'UTC')));
    }

    public function test_null_reste_null(): void
    {
        $this->assertNull(LocalDate::of(null));
    }

    public function test_aujourd_hui_et_l_annee_viennent_du_fuseau_de_l_entreprise(): void
    {
        $now = Carbon::now(config('btp.timezone'));

        $this->assertSame($now->toDateString(), LocalDate::today());
        $this->assertSame((int) $now->format('Y'), LocalDate::year());
    }
}
