<?php

declare(strict_types=1);

namespace Tests\Unit;

use App\Enums\Unit;
use PHPUnit\Framework\TestCase;

/** Les conversions universelles doivent rester celles de src/lib/units.ts. */
final class UnitTest extends TestCase
{
    public function test_conversions_universelles(): void
    {
        $this->assertSame(1000.0, Unit::builtInFactor(Unit::T, Unit::Kg));
        $this->assertSame(0.001, Unit::builtInFactor(Unit::Kg, Unit::T));
        $this->assertSame(1000.0, Unit::builtInFactor(Unit::M3, Unit::L));
        $this->assertSame(0.001, Unit::builtInFactor(Unit::L, Unit::M3));
    }

    public function test_aucune_conversion_sans_facteur_explicite(): void
    {
        $this->assertNull(Unit::builtInFactor(Unit::Sac, Unit::Kg));
        $this->assertNull(Unit::builtInFactor(Unit::U, Unit::M));
        $this->assertNull(Unit::builtInFactor(Unit::M2, Unit::M3));
        // Une journée de travail dépend de l'organisation : jamais d'équivalence automatique.
        $this->assertNull(Unit::builtInFactor(Unit::H, Unit::J));
        $this->assertNull(Unit::builtInFactor(Unit::J, Unit::H));
        $this->assertNull(Unit::builtInFactor(Unit::Kg, Unit::Kg));
    }

    public function test_les_unites_de_materiaux_excluent_le_temps_et_le_forfait(): void
    {
        $values = array_map(static fn (Unit $u): string => $u->value, Unit::materialUnits());

        $this->assertSame(['m', 'm2', 'm3', 'kg', 't', 'u', 'sac', 'L'], $values);
        $this->assertNotContains('h', $values);
        $this->assertNotContains('j', $values);
        $this->assertNotContains('forfait', $values);
    }
}
