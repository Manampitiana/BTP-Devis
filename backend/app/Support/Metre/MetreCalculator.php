<?php

declare(strict_types=1);

namespace App\Support\Metre;

use App\Enums\MetreMethod;
use App\Enums\Unit;
use App\Models\Room;
use Illuminate\Validation\ValidationException;

/**
 * Calcul d'une ligne de métré côté serveur (cahier des charges, 6.2 et annexe A). Copie fidèle de
 * src/lib/formulas.ts, src/lib/rooms.ts et src/lib/metre.ts : le serveur est la référence, l'interface ne fait
 * qu'aperçu. Toute modification doit être faite aux deux endroits (puis testée : MetreCalculatorTest).
 *
 * Chaque résultat garde sa formule et ses paramètres (traçabilité). Ce sont des estimations de métré,
 * jamais un dimensionnement structurel.
 */
final class MetreCalculator
{
    /** Garde-fou contre les fautes de frappe (1 km). */
    private const MAX_DIMENSION_M = 1000.0;

    /** Quantité maximale d'une saisie manuelle (même borne que le formulaire). */
    private const MAX_MANUAL = 10_000_000.0;

    /**
     * Arrondi des quantités à 3 décimales, « demi vers le haut » comme Math.round du frontend.
     * Écrit sans round() : le résultat de round() a changé entre versions de PHP pour certains flottants.
     */
    public static function roundQty(float $n): float
    {
        return floor($n * 1000 + 0.5) / 1000;
    }

    /**
     * @param  array<string, mixed>  $inputs  longueur, largeur, hauteur ou quantité, selon la méthode
     * @return array{result: array{value: float, unit: string, formula: string, params: array<string, float>, status: string, manual: bool}, reasons: list<string>}
     *
     * @throws ValidationException
     */
    public function compute(MetreMethod $method, array $inputs, Unit $itemUnit, ?Room $room, bool $structural): array
    {
        $reasons = [];
        if ($structural) {
            $reasons[] = 'Ouvrage structurel : validation humaine obligatoire';
        }

        if ($method->needsRoom()) {
            if ($room === null) {
                throw ValidationException::withMessages(['roomId' => ['Choisissez une pièce']]);
            }
            $raw = $this->fromRoom($method, $room);
            if ($room->status->value !== 'validee') {
                $reasons[] = 'Dimensions de « '.$room->name.' » non validées';
            }
        } else {
            $raw = match ($method) {
                MetreMethod::RectArea => $this->rectArea($this->dim($inputs, 'length', 'Longueur'), $this->dim($inputs, 'width', 'Largeur')),
                MetreMethod::BoxVolume => $this->boxVolume(
                    $this->dim($inputs, 'length', 'Longueur'),
                    $this->dim($inputs, 'width', 'Largeur'),
                    $this->dim($inputs, 'height', 'Hauteur / épaisseur'),
                ),
                default => $this->manual($inputs, $itemUnit),
            };
        }

        if ($raw['unit'] !== $itemUnit->value) {
            throw ValidationException::withMessages(['workItemId' => ['L’unité du calcul ne correspond pas à celle de l’ouvrage']]);
        }

        $raw['status'] = $reasons === [] ? 'calculee' : 'a_verifier';

        return ['result' => $raw, 'reasons' => $reasons];
    }

    /** Statut d'une ligne à sa création : une saisie manuelle reste en brouillon tant qu'elle n'est pas contrôlée. */
    public static function initialStatus(array $result): string
    {
        if ($result['status'] === 'a_verifier') {
            return 'a_verifier';
        }

        return $result['manual'] ? 'brouillon' : 'calculee';
    }

    // ------------------------------------------------------------------ Pièces

    /** @return array{value: float, unit: string, formula: string, params: array<string, float>, status: string, manual: bool} */
    private function fromRoom(MetreMethod $method, Room $room): array
    {
        $length = (float) $room->length;
        $width = (float) $room->width;
        $height = (float) $room->height;

        return match ($method) {
            MetreMethod::RoomFloorArea => $this->rectArea($this->checkDim('Longueur', $length, 'roomId'), $this->checkDim('Largeur', $width, 'roomId')),
            MetreMethod::RoomVolume => $this->boxVolume(
                $this->checkDim('Longueur', $length, 'roomId'),
                $this->checkDim('Largeur', $width, 'roomId'),
                $this->checkDim('Hauteur / épaisseur', $height, 'roomId'),
            ),
            MetreMethod::RoomPerimeter => $this->rectPerimeter($this->checkDim('Longueur', $length, 'roomId'), $this->checkDim('Largeur', $width, 'roomId')),
            default => $this->roomWallArea($length, $width, $height, $this->openingsArea($room)),
        };
    }

    /** Surface des ouvertures d'une pièce : somme de largeur × hauteur × quantité, arrondie. */
    public function openingsArea(Room $room): float
    {
        $sum = 0.0;
        foreach ($room->openings as $o) {
            $sum += (float) $o['width'] * (float) $o['height'] * (int) $o['quantity'];
        }

        return self::roundQty($sum);
    }

    /** Surface nette des murs = périmètre × hauteur − ouvertures (le périmètre est celui arrondi). */
    private function roomWallArea(float $length, float $width, float $height, float $opened): array
    {
        $perimeter = $this->rectPerimeter($this->checkDim('Longueur', $length, 'roomId'), $this->checkDim('Largeur', $width, 'roomId'));
        $p = $perimeter['value'];
        $this->checkDim('Hauteur', $height, 'roomId');

        $gross = $p * $height;
        if ($opened > $gross) {
            throw ValidationException::withMessages(['roomId' => ['Les ouvertures dépassent la surface du mur']]);
        }

        return [
            'value' => self::roundQty($gross - $opened), 'unit' => 'm2', 'formula' => 'P × H − ouvertures',
            'params' => ['P' => $p, 'H' => $height, 'ouvertures' => $opened], 'status' => 'calculee', 'manual' => false,
        ];
    }

    // ---------------------------------------------------------------- Formules

    private function rectArea(float $length, float $width): array
    {
        return $this->build($length * $width, 'm2', 'L × l', ['L' => $length, 'l' => $width]);
    }

    private function boxVolume(float $length, float $width, float $height): array
    {
        return $this->build($length * $width * $height, 'm3', 'L × l × h', ['L' => $length, 'l' => $width, 'h' => $height]);
    }

    private function rectPerimeter(float $length, float $width): array
    {
        return $this->build(2 * ($length + $width), 'm', '2 × (L + l)', ['L' => $length, 'l' => $width]);
    }

    /** @param array<string, mixed> $inputs */
    private function manual(array $inputs, Unit $unit): array
    {
        $value = $inputs['value'] ?? null;
        if (! is_numeric($value) || (float) $value <= 0 || (float) $value > self::MAX_MANUAL) {
            throw ValidationException::withMessages(['inputs.value' => ['Quantité invalide']]);
        }

        return [
            'value' => self::roundQty((float) $value), 'unit' => $unit->value, 'formula' => 'Saisie manuelle',
            'params' => [], 'status' => 'calculee', 'manual' => true,
        ];
    }

    /**
     * @param  array<string, float>  $params
     * @return array{value: float, unit: string, formula: string, params: array<string, float>, status: string, manual: bool}
     */
    private function build(float $value, string $unit, string $formula, array $params): array
    {
        return ['value' => self::roundQty($value), 'unit' => $unit, 'formula' => $formula, 'params' => $params, 'status' => 'calculee', 'manual' => false];
    }

    // ------------------------------------------------------------- Dimensions

    /** @param array<string, mixed> $inputs */
    private function dim(array $inputs, string $key, string $label): float
    {
        $value = $inputs[$key] ?? null;
        if (! is_numeric($value)) {
            throw ValidationException::withMessages(["inputs.{$key}" => ["{$label} : valeur invalide"]]);
        }

        return $this->checkDim($label, (float) $value, "inputs.{$key}");
    }

    private function checkDim(string $label, float $value, string $field): float
    {
        $error = match (true) {
            ! is_finite($value) => "{$label} : valeur invalide",
            $value <= 0 => "{$label} doit être supérieur à 0",
            $value > self::MAX_DIMENSION_M => "{$label} semble irréaliste (> 1000 m), vérifiez l'unité",
            default => null,
        };
        if ($error !== null) {
            throw ValidationException::withMessages([$field => [$error]]);
        }

        return $value;
    }
}
