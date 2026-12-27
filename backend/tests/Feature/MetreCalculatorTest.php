<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Enums\MetreMethod;
use App\Enums\Unit;
use App\Models\Room;
use App\Support\Metre\MetreCalculator;
use Illuminate\Validation\ValidationException;
use Tests\TestCase;

/**
 * Les formules du serveur doivent donner les mêmes résultats que src/lib/formulas.ts et src/lib/rooms.ts
 * (le frontend s'en sert pour l'aperçu). Aucune base de données ici.
 */
final class MetreCalculatorTest extends TestCase
{
    private MetreCalculator $calculator;

    protected function setUp(): void
    {
        parent::setUp();
        $this->calculator = new MetreCalculator();
    }

    /**
     * @param  list<array{id: string, label: string, width: float, height: float, quantity: int}>  $openings
     */
    private function room(float $length = 6.4, float $width = 4.8, float $height = 2.8, array $openings = [], string $status = 'validee', string $name = 'Séjour'): Room
    {
        $room = new Room();
        $room->forceFill(['name' => $name, 'length' => $length, 'width' => $width, 'height' => $height, 'openings' => $openings, 'status' => $status]);

        return $room;
    }

    /** @return array<string, list<string>> */
    private function errors(callable $call): array
    {
        try {
            $call();
        } catch (ValidationException $e) {
            return $e->errors();
        }
        $this->fail('Une ValidationException était attendue.');
    }

    public function test_arrondi_a_trois_decimales_demi_vers_le_haut(): void
    {
        $this->assertSame(1.235, MetreCalculator::roundQty(1.23456));
        $this->assertSame(2.5, MetreCalculator::roundQty(2.5));
        $this->assertSame(0.0, MetreCalculator::roundQty(0.0004));
        $this->assertSame(0.001, MetreCalculator::roundQty(0.0005));
        $this->assertSame(30.72, MetreCalculator::roundQty(6.4 * 4.8));
    }

    public function test_surface_de_sol_d_une_piece(): void
    {
        $out = $this->calculator->compute(MetreMethod::RoomFloorArea, [], Unit::M2, $this->room(), false);

        $this->assertSame(30.72, $out['result']['value']);
        $this->assertSame('m2', $out['result']['unit']);
        $this->assertSame('L × l', $out['result']['formula']);
        $this->assertSame(['L' => 6.4, 'l' => 4.8], $out['result']['params']);
        $this->assertSame('calculee', $out['result']['status']);
        $this->assertFalse($out['result']['manual']);
        $this->assertSame([], $out['reasons']);
    }

    public function test_volume_et_perimetre_d_une_piece(): void
    {
        $volume = $this->calculator->compute(MetreMethod::RoomVolume, [], Unit::M3, $this->room(), false);
        $this->assertSame(86.016, $volume['result']['value']);
        $this->assertSame('L × l × h', $volume['result']['formula']);
        $this->assertSame(['L' => 6.4, 'l' => 4.8, 'h' => 2.8], $volume['result']['params']);

        $perimeter = $this->calculator->compute(MetreMethod::RoomPerimeter, [], Unit::M, $this->room(), false);
        $this->assertSame(22.4, $perimeter['result']['value']);
        $this->assertSame('m', $perimeter['result']['unit']);
        $this->assertSame('2 × (L + l)', $perimeter['result']['formula']);
    }

    public function test_surface_nette_des_murs_deduit_les_ouvertures(): void
    {
        $room = $this->room(openings: [
            ['id' => 'o1', 'label' => 'Porte', 'width' => 0.9, 'height' => 2.1, 'quantity' => 1],
            ['id' => 'o2', 'label' => 'Fenêtre', 'width' => 1.2, 'height' => 1.2, 'quantity' => 2],
        ]);

        $out = $this->calculator->compute(MetreMethod::RoomWallArea, [], Unit::M2, $room, false);

        $this->assertSame(57.95, $out['result']['value']);
        $this->assertSame('P × H − ouvertures', $out['result']['formula']);
        $this->assertSame(['P' => 22.4, 'H' => 2.8, 'ouvertures' => 4.77], $out['result']['params']);
    }

    public function test_la_cuisine_de_la_demonstration(): void
    {
        $room = $this->room(3.5, 3.2, 2.8, [['id' => 'o3', 'label' => 'Fenêtre', 'width' => 1.2, 'height' => 1.2, 'quantity' => 1]], 'a_verifier', 'Cuisine');

        $out = $this->calculator->compute(MetreMethod::RoomWallArea, [], Unit::M2, $room, false);

        $this->assertSame(36.08, $out['result']['value']);
        $this->assertSame(['P' => 13.4, 'H' => 2.8, 'ouvertures' => 1.44], $out['result']['params']);
    }

    public function test_les_ouvertures_ne_peuvent_pas_depasser_le_mur(): void
    {
        $room = $this->room(2, 2, 2.5, [['id' => 'o', 'label' => 'Baie', 'width' => 5, 'height' => 2, 'quantity' => 3]]);

        $errors = $this->errors(fn () => $this->calculator->compute(MetreMethod::RoomWallArea, [], Unit::M2, $room, false));

        $this->assertSame(['Les ouvertures dépassent la surface du mur'], $errors['roomId']);
    }

    public function test_les_ouvertures_arrondies_comme_le_frontend(): void
    {
        $room = $this->room(openings: [['id' => 'o', 'label' => 'x', 'width' => 0.333, 'height' => 0.333, 'quantity' => 3]]);

        $this->assertSame(0.333, $this->calculator->openingsArea($room));
        $this->assertSame(0.0, $this->calculator->openingsArea($this->room()));
    }

    public function test_formules_a_saisie_libre(): void
    {
        $area = $this->calculator->compute(MetreMethod::RectArea, ['length' => 5, 'width' => 3.2], Unit::M2, null, false);
        $this->assertSame(16.0, $area['result']['value']);
        $this->assertSame(['L' => 5.0, 'l' => 3.2], $area['result']['params']);

        $box = $this->calculator->compute(MetreMethod::BoxVolume, ['length' => 3, 'width' => 2, 'height' => 0.15], Unit::M3, null, false);
        $this->assertSame(0.9, $box['result']['value']);
        $this->assertSame('L × l × h', $box['result']['formula']);
    }

    public function test_saisie_manuelle_dans_l_unite_de_l_ouvrage(): void
    {
        $out = $this->calculator->compute(MetreMethod::Manual, ['value' => 2.5], Unit::Sac, null, false);

        $this->assertSame(2.5, $out['result']['value']);
        $this->assertSame('sac', $out['result']['unit']);
        $this->assertSame('Saisie manuelle', $out['result']['formula']);
        $this->assertSame([], $out['result']['params']);
        $this->assertTrue($out['result']['manual']);
    }

    public function test_saisie_manuelle_invalide(): void
    {
        foreach ([0, -1, 10_000_001, 'abc', null] as $bad) {
            $errors = $this->errors(fn () => $this->calculator->compute(MetreMethod::Manual, ['value' => $bad], Unit::M3, null, false));
            $this->assertSame(['Quantité invalide'], $errors['inputs.value'], var_export($bad, true));
        }
        $this->assertSame(10_000_000.0, $this->calculator->compute(MetreMethod::Manual, ['value' => 10_000_000], Unit::M3, null, false)['result']['value']);
    }

    public function test_dimensions_invalides(): void
    {
        $call = fn (array $inputs) => fn () => $this->calculator->compute(MetreMethod::RectArea, $inputs, Unit::M2, null, false);

        $this->assertSame(['Longueur doit être supérieur à 0'], $this->errors($call(['length' => 0, 'width' => 2]))['inputs.length']);
        $this->assertSame(['Largeur doit être supérieur à 0'], $this->errors($call(['length' => 2, 'width' => -1]))['inputs.width']);
        $this->assertSame(['Longueur semble irréaliste (> 1000 m), vérifiez l\'unité'], $this->errors($call(['length' => 1000.5, 'width' => 2]))['inputs.length']);
        $this->assertSame(['Largeur : valeur invalide'], $this->errors($call(['length' => 2]))['inputs.width']);
        $this->assertSame(['Longueur : valeur invalide'], $this->errors($call(['length' => 'abc', 'width' => 2]))['inputs.length']);
        // 1000 m exactement reste permis.
        $this->assertSame(2000.0, $this->calculator->compute(MetreMethod::RectArea, ['length' => 1000, 'width' => 2], Unit::M2, null, false)['result']['value']);
    }

    public function test_une_methode_de_piece_exige_une_piece(): void
    {
        foreach ([MetreMethod::RoomFloorArea, MetreMethod::RoomWallArea, MetreMethod::RoomVolume, MetreMethod::RoomPerimeter] as $method) {
            $errors = $this->errors(fn () => $this->calculator->compute($method, [], $method->unit() ?? Unit::M2, null, false));
            $this->assertSame(['Choisissez une pièce'], $errors['roomId']);
        }
    }

    public function test_l_unite_du_calcul_doit_etre_celle_de_l_ouvrage(): void
    {
        $errors = $this->errors(fn () => $this->calculator->compute(MetreMethod::RectArea, ['length' => 2, 'width' => 2], Unit::M3, null, false));

        $this->assertSame(['L’unité du calcul ne correspond pas à celle de l’ouvrage'], $errors['workItemId']);
        $this->errors(fn () => $this->calculator->compute(MetreMethod::RoomPerimeter, [], Unit::M2, $this->room(), false));
    }

    public function test_un_ouvrage_structurel_ou_une_piece_non_validee_impose_a_verifier(): void
    {
        $structural = $this->calculator->compute(MetreMethod::RoomVolume, [], Unit::M3, $this->room(), true);
        $this->assertSame('a_verifier', $structural['result']['status']);
        $this->assertSame(['Ouvrage structurel : validation humaine obligatoire'], $structural['reasons']);

        $draft = $this->calculator->compute(MetreMethod::RoomFloorArea, [], Unit::M2, $this->room(status: 'brouillon', name: 'Cuisine'), false);
        $this->assertSame('a_verifier', $draft['result']['status']);
        $this->assertSame(['Dimensions de « Cuisine » non validées'], $draft['reasons']);

        $both = $this->calculator->compute(MetreMethod::RoomVolume, [], Unit::M3, $this->room(status: 'a_verifier'), true);
        $this->assertCount(2, $both['reasons']);
    }

    public function test_une_saisie_libre_n_est_pas_bloquee_par_l_etat_d_une_piece(): void
    {
        $out = $this->calculator->compute(MetreMethod::RectArea, ['length' => 2, 'width' => 2], Unit::M2, null, false);

        $this->assertSame('calculee', $out['result']['status']);
        $this->assertSame([], $out['reasons']);
    }

    public function test_statut_initial(): void
    {
        $this->assertSame('a_verifier', MetreCalculator::initialStatus(['status' => 'a_verifier', 'manual' => false]));
        $this->assertSame('a_verifier', MetreCalculator::initialStatus(['status' => 'a_verifier', 'manual' => true]));
        $this->assertSame('brouillon', MetreCalculator::initialStatus(['status' => 'calculee', 'manual' => true]));
        $this->assertSame('calculee', MetreCalculator::initialStatus(['status' => 'calculee', 'manual' => false]));
    }
}
