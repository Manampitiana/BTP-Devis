<?php

declare(strict_types=1);

namespace App\Services;

use App\Models\EstimateLine;
use App\Models\EstimateSection;
use App\Models\EstimateVersion;
use App\Models\MetreLine;
use App\Support\Estimate\Totals;
use App\Support\Metre\MetreCalculator;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use OverflowException;

/**
 * Écriture du contenu d'une version de devis (lots et lignes). À appeler DANS une transaction, après avoir verrouillé
 * la version et vérifié qu'elle est un brouillon : ce service n'en décide pas, il écrit.
 *
 * Les écritures passent par le générateur de requêtes (pas de modèle par ligne) : un devis compte des centaines de
 * lignes. Les identifiants sont attribués ici : ceux du navigateur ne sont jamais lus.
 *
 * Forme d'un lot : ['name' => string, 'lines' => list<ligne>] ; d'une ligne : code, designation, unit, quantity,
 * unitPrice, category, source, metreLineId, workItemId, flag (voir EstimateContentRequest::sections()).
 */
final class EstimateContent
{
    /**
     * Références et montants : rien ne s'écrit si une règle est violée.
     *  - une ligne de métré citée appartient au projet du devis, et n'est citée qu'une fois ;
     *  - les montants tiennent dans un entier (jamais de montant faux en cas de dépassement).
     *
     * @param  list<array<string, mixed>>  $sections
     * @param  array{overheadPct: float|int, discountPct: float|int, taxPct: float|int}  $params
     *
     * @throws ValidationException
     */
    public function assertValid(string $projectId, array $sections, array $params): void
    {
        $metreIds = [];
        foreach ($sections as $section) {
            foreach ($section['lines'] as $line) {
                if ($line['metreLineId'] !== null) {
                    $metreIds[] = $line['metreLineId'];
                }
            }
        }

        if (count($metreIds) !== count(array_unique($metreIds))) {
            throw ValidationException::withMessages(['sections' => ['Une même ligne de métré ne peut pas figurer deux fois dans le devis.']]);
        }
        if ($metreIds !== []) {
            $known = MetreLine::query()->where('project_id', $projectId)->whereIn('id', $metreIds)->count();
            if ($known !== count($metreIds)) {
                throw ValidationException::withMessages(['sections' => ['Une ligne de métré citée n’appartient pas à ce projet.']]);
            }
        }

        try {
            Totals::compute(array_merge(...array_map(static fn (array $s): array => $s['lines'], $sections)), $params);
        } catch (OverflowException) {
            throw ValidationException::withMessages(['sections' => ['Le montant du devis est trop élevé : vérifiez les quantités et les prix.']]);
        }
    }

    /**
     * Remplace tout le contenu de la version.
     *
     * @param  list<array<string, mixed>>  $sections
     */
    public function replace(EstimateVersion $version, array $sections): void
    {
        $sectionIds = EstimateSection::query()->where('estimate_version_id', $version->id)->pluck('id');
        // Requêtes directes (aucun événement de modèle) : la version vient d'être verrouillée et reconnue brouillon.
        EstimateLine::query()->whereIn('estimate_section_id', $sectionIds)->delete();
        EstimateSection::query()->where('estimate_version_id', $version->id)->delete();

        $this->insert($version, $sections, 1);
    }

    /**
     * Ajoute des lots à la fin : un lot de même nom reçoit les lignes, sinon il est créé (comme mergeSections du frontend).
     *
     * @param  list<array<string, mixed>>  $incoming
     */
    public function append(EstimateVersion $version, array $incoming): void
    {
        $existing = EstimateSection::query()->where('estimate_version_id', $version->id)->orderBy('position')->get();
        $nextSection = (int) $existing->max('position') + 1;
        $new = [];

        foreach ($incoming as $section) {
            $target = $existing->first(static fn (EstimateSection $s): bool => $s->name === $section['name']);
            if ($target === null) {
                $new[] = $section;

                continue;
            }
            $start = (int) EstimateLine::query()->where('estimate_section_id', $target->id)->max('position') + 1;
            $this->insertLines($target->id, $section['lines'], $start);
        }

        $this->insert($version, $new, $nextSection);
    }

    /** Copie le contenu d'une version dans une autre (nouveaux identifiants, mêmes quantités, prix et drapeaux). */
    public function copy(EstimateVersion $from, EstimateVersion $to): void
    {
        $sections = [];
        foreach ($from->sections()->with('lines')->get() as $section) {
            $sections[] = [
                'name' => $section->name,
                'lines' => $section->lines->map(static fn (EstimateLine $l): array => [
                    'code' => $l->code,
                    'designation' => $l->designation,
                    'unit' => $l->unit->value,
                    'quantity' => $l->quantity,
                    'unitPrice' => $l->unit_price,
                    'category' => $l->category->value,
                    'source' => $l->source->value,
                    'metreLineId' => $l->metre_line_id,
                    'workItemId' => $l->work_item_id,
                    'flag' => $l->flag,
                ])->all(),
            ];
        }

        $this->insert($to, $sections, 1);
    }

    /**
     * Lignes de métré déjà présentes dans la version : on n'importe pas deux fois la même quantité.
     *
     * @return list<string>
     */
    public function importedMetreIds(EstimateVersion $version): array
    {
        return EstimateLine::query()
            ->whereIn('estimate_section_id', EstimateSection::query()->where('estimate_version_id', $version->id)->select('id'))
            ->whereNotNull('metre_line_id')
            ->pluck('metre_line_id')
            ->map(static fn (mixed $id): string => (string) $id)
            ->all();
    }

    // ------------------------------------------------------------------ Écriture

    /** @param  list<array<string, mixed>>  $sections */
    private function insert(EstimateVersion $version, array $sections, int $firstPosition): void
    {
        $now = now();
        $position = $firstPosition;
        foreach ($sections as $section) {
            $id = (string) Str::uuid();
            DB::table('estimate_sections')->insert([
                'id' => $id, 'estimate_version_id' => $version->id, 'name' => $section['name'],
                'position' => $position++, 'created_at' => $now, 'updated_at' => $now,
            ]);
            $this->insertLines($id, $section['lines'], 1);
        }
    }

    /** @param  list<array<string, mixed>>  $lines */
    private function insertLines(string $sectionId, array $lines, int $firstPosition): void
    {
        $now = now();
        $rows = [];
        foreach ($lines as $i => $line) {
            $code = isset($line['code']) ? trim((string) $line['code']) : '';
            $flag = isset($line['flag']) ? trim((string) $line['flag']) : '';
            $rows[] = [
                'id' => (string) Str::uuid(),
                'estimate_section_id' => $sectionId,
                'position' => $firstPosition + $i,
                'code' => $code === '' ? null : $code,
                'designation' => trim((string) $line['designation']),
                'unit' => $line['unit'],
                'quantity' => MetreCalculator::roundQty((float) $line['quantity']),
                'unit_price' => (int) $line['unitPrice'],
                'category' => $line['category'],
                'source' => $line['source'],
                'metre_line_id' => $line['metreLineId'] ?? null,
                'work_item_id' => $line['workItemId'] ?? null,
                'flag' => $flag === '' ? null : $flag,
                'created_at' => $now,
                'updated_at' => $now,
            ];
        }
        foreach (array_chunk($rows, 100) as $chunk) {
            DB::table('estimate_lines')->insert($chunk);
        }
    }
}
