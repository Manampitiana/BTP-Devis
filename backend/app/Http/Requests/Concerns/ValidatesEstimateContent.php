<?php

declare(strict_types=1);

namespace App\Http\Requests\Concerns;

use App\Enums\CostCategory;
use App\Enums\EstimateLineSource;
use App\Enums\Unit;
use Illuminate\Validation\Rule;

/**
 * Règles communes au contenu d'un devis (lots, lignes, taux), pour la création et l'enregistrement d'un brouillon.
 * Un brouillon peut être incomplet (prix à 0, quantité à 0) : c'est le contrôle avant soumission qui l'exige.
 * Les identifiants envoyés par le navigateur ne sont jamais lus : le serveur attribue les siens.
 */
trait ValidatesEstimateContent
{
    /** Quantité maximale d'une ligne (même borne que le formulaire). */
    private const MAX_QUANTITY = 10_000_000;

    /** Prix unitaire maximal : borne de bon sens, pour que les montants tiennent toujours dans un entier. */
    private const MAX_UNIT_PRICE = 100_000_000_000;

    /**
     * « present » et non « required » : un brouillon sans aucun lot (liste vide) est un contenu valide.
     *
     * @return array<string, list<mixed>>
     */
    protected function contentRules(bool $sectionsRequired): array
    {
        return [
            'sections' => [$sectionsRequired ? 'present' : 'sometimes', 'array', 'max:60'],
            'sections.*.name' => ['required', 'string', 'max:190'],
            'sections.*.lines' => ['present', 'array', 'max:500'],
            'sections.*.lines.*.code' => ['nullable', 'string', 'max:30'],
            'sections.*.lines.*.designation' => ['required', 'string', 'max:300'],
            'sections.*.lines.*.unit' => ['required', Rule::enum(Unit::class)],
            'sections.*.lines.*.quantity' => ['required', 'numeric', 'min:0', 'max:'.self::MAX_QUANTITY],
            'sections.*.lines.*.unitPrice' => ['required', 'integer', 'min:0', 'max:'.self::MAX_UNIT_PRICE],
            'sections.*.lines.*.category' => ['required', Rule::enum(CostCategory::class)],
            'sections.*.lines.*.source' => ['required', Rule::enum(EstimateLineSource::class)],
            // « bail » : un identifiant qui n'est pas un UUID n'interroge jamais la base.
            'sections.*.lines.*.metreLineId' => ['bail', 'nullable', 'uuid', Rule::exists('metre_lines', 'id')],
            'sections.*.lines.*.workItemId' => ['bail', 'nullable', 'uuid', Rule::exists('work_items', 'id')],
            'sections.*.lines.*.flag' => ['nullable', 'string', 'max:300'],
        ];
    }

    /**
     * @return array<string, string>
     */
    protected function contentMessages(): array
    {
        return [
            'sections.present' => 'Le contenu du devis est requis.',
            'sections.max' => 'Un devis ne peut pas compter plus de 60 lots.',
            'sections.*.name.required' => 'Donnez un nom à chaque lot.',
            'sections.*.lines.present' => 'Chaque lot doit contenir une liste de lignes (éventuellement vide).',
            'sections.*.lines.max' => 'Un lot ne peut pas compter plus de 500 lignes.',
            'sections.*.lines.*.designation.required' => 'Saisissez la désignation de chaque ligne.',
            'sections.*.lines.*.unit.required' => 'Choisissez l’unité de chaque ligne.',
            'sections.*.lines.*.unit.enum' => 'Unité invalide.',
            'sections.*.lines.*.quantity.required' => 'Quantité requise.',
            'sections.*.lines.*.quantity.numeric' => 'Quantité invalide.',
            'sections.*.lines.*.quantity.min' => 'La quantité ne peut pas être négative.',
            'sections.*.lines.*.quantity.max' => 'Quantité trop élevée : vérifiez l’unité.',
            'sections.*.lines.*.unitPrice.required' => 'Prix requis (0 si à définir).',
            'sections.*.lines.*.unitPrice.integer' => 'Le prix doit être un nombre entier d’Ariary.',
            'sections.*.lines.*.unitPrice.min' => 'Le prix ne peut pas être négatif.',
            'sections.*.lines.*.unitPrice.max' => 'Prix trop élevé : vérifiez la saisie.',
            'sections.*.lines.*.category.required' => 'Choisissez la catégorie de coût de chaque ligne.',
            'sections.*.lines.*.category.enum' => 'Catégorie de coût invalide.',
            'sections.*.lines.*.source.enum' => 'Origine de ligne invalide.',
            'sections.*.lines.*.metreLineId.exists' => 'Cette ligne de métré n’existe pas.',
            'sections.*.lines.*.workItemId.exists' => 'Cet ouvrage n’existe pas.',
        ];
    }

    /**
     * Les lots et lignes validés, sous la forme attendue par App\Services\EstimateContent (clés toutes présentes).
     *
     * @return list<array{name: string, lines: list<array<string, mixed>>}>
     */
    public function sections(): array
    {
        $sections = [];
        foreach ($this->validated()['sections'] ?? [] as $section) {
            $lines = [];
            foreach ($section['lines'] as $line) {
                $lines[] = [
                    'code' => $line['code'] ?? null,
                    'designation' => trim((string) $line['designation']),
                    'unit' => $line['unit'],
                    'quantity' => (float) $line['quantity'],
                    'unitPrice' => (int) $line['unitPrice'],
                    'category' => $line['category'],
                    'source' => $line['source'],
                    'metreLineId' => $line['metreLineId'] ?? null,
                    'workItemId' => $line['workItemId'] ?? null,
                    'flag' => $line['flag'] ?? null,
                ];
            }
            $sections[] = ['name' => trim((string) $section['name']), 'lines' => $lines];
        }

        return $sections;
    }
}
