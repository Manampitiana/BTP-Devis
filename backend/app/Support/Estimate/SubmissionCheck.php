<?php

declare(strict_types=1);

namespace App\Support\Estimate;

/**
 * Contrôles avant soumission ou émission d'un devis. Copie fidèle de checkBeforeSubmit (src/lib/estimates.ts),
 * mêmes messages : l'interface les affiche tels quels. Classe pure.
 */
final class SubmissionCheck
{
    /**
     * @param  list<array{designation: string, quantity: float|int, unitPrice: int, flag: ?string}>  $lines
     * @param  array{overheadPct: float|int, discountPct: float|int, taxPct: float|int}  $params
     * @param  string  $today  AAAA-MM-JJ
     * @return list<string>
     */
    public static function problems(array $lines, array $params, ?string $validUntil, string $today): array
    {
        $problems = [];
        if ($lines === []) {
            $problems[] = 'Le devis ne contient aucune ligne.';
        }

        foreach ($lines as $line) {
            $designation = trim($line['designation']);
            $name = $designation !== '' ? "« {$designation} »" : 'Une ligne sans désignation';
            if ($designation === '') {
                $problems[] = 'Une ligne n’a pas de désignation.';
            }
            if (! ($line['quantity'] > 0)) {
                $problems[] = "{$name} : quantité à renseigner.";
            }
            if (! ($line['unitPrice'] > 0)) {
                $problems[] = "{$name} : prix à renseigner.";
            }
        }

        $flagged = count(array_filter($lines, static fn (array $l): bool => $l['flag'] !== null && $l['flag'] !== ''));
        if ($flagged > 0) {
            $problems[] = $flagged.' '.($flagged > 1 ? 'lignes sont à vérifier' : 'ligne est à vérifier').'.';
        }

        $paramsError = Totals::paramsError($params);
        if ($paramsError !== null) {
            $problems[] = $paramsError;
        }

        if ($validUntil === null || $validUntil === '') {
            $problems[] = 'Indiquez la date de validité du devis.';
        } elseif ($validUntil < $today) {
            $problems[] = 'La date de validité est dépassée.';
        }

        return $problems;
    }
}
