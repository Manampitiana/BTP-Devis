<?php

declare(strict_types=1);

namespace App\Support;

use Carbon\CarbonImmutable;
use Carbon\CarbonInterface;

/**
 * Dates « civiles » de l'entreprise. Un horodatage est stocké en UTC ; la date qu'on en tire
 * (AAAA-MM-JJ) est celle de Madagascar : 22 h 30 UTC le 26 novembre est déjà le 27 novembre à Antananarivo.
 */
final class LocalDate
{
    private static function timezone(): string
    {
        return (string) config('btp.timezone');
    }

    /** Date du jour à Madagascar, AAAA-MM-JJ. */
    public static function today(): string
    {
        return CarbonImmutable::now(self::timezone())->toDateString();
    }

    /** Année civile courante à Madagascar. */
    public static function year(): int
    {
        return (int) CarbonImmutable::now(self::timezone())->format('Y');
    }

    /** Date (AAAA-MM-JJ) à Madagascar d'un horodatage ; null reste null. */
    public static function of(?CarbonInterface $at): ?string
    {
        return $at === null ? null : CarbonImmutable::instance($at)->setTimezone(self::timezone())->toDateString();
    }
}
