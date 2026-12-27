<?php

declare(strict_types=1);

namespace App\Enums;

/** Méthodes de calcul d'une ligne de métré. Mêmes valeurs que src/types/metre.ts. */
enum MetreMethod: string
{
    case RoomFloorArea = 'room_floor_area';
    case RoomWallArea = 'room_wall_area';
    case RoomVolume = 'room_volume';
    case RoomPerimeter = 'room_perimeter';
    case RectArea = 'rect_area';
    case BoxVolume = 'box_volume';
    case Manual = 'manual';

    /** Les quatre premières lisent les dimensions d'une pièce ; les autres, la saisie de l'utilisateur. */
    public function needsRoom(): bool
    {
        return match ($this) {
            self::RoomFloorArea, self::RoomWallArea, self::RoomVolume, self::RoomPerimeter => true,
            default => false,
        };
    }

    /** Unité du résultat. Null : celle de l'ouvrage (saisie manuelle). */
    public function unit(): ?Unit
    {
        return match ($this) {
            self::RoomFloorArea, self::RoomWallArea, self::RectArea => Unit::M2,
            self::RoomVolume, self::BoxVolume => Unit::M3,
            self::RoomPerimeter => Unit::M,
            self::Manual => null,
        };
    }

    /**
     * Champs de saisie utiles à la méthode.
     *
     * @return list<string>
     */
    public function fields(): array
    {
        return match ($this) {
            self::RectArea => ['length', 'width'],
            self::BoxVolume => ['length', 'width', 'height'],
            self::Manual => ['value'],
            default => [],
        };
    }
}
