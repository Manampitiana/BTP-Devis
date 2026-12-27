<?php

declare(strict_types=1);

namespace App\Http\Requests;

use App\Models\User;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Validator;

/**
 * Enregistrement de la recette d'un ouvrage (droit « modifier » le catalogue). Les composants sont remplacés
 * d'un bloc. Aucun dosage n'est imposé : les quantités et les pertes viennent de la saisie de l'entreprise.
 */
final class RecipeRequest extends FormRequest
{
    public function authorize(): bool
    {
        $user = $this->user();

        return $user instanceof User && $user->hasPermission('modifier', 'catalog');
    }

    /**
     * @return array<string, list<mixed>>
     */
    public function rules(): array
    {
        return [
            'components' => ['present', 'array', 'max:100'],
            'components.*.materialId' => ['bail', 'required', 'uuid', Rule::exists('materials', 'id')],
            'components.*.quantityPerUnit' => ['required', 'numeric', 'gt:0', 'max:1000000'],
            'components.*.lossPct' => ['required', 'numeric', 'min:0', 'max:100'],
            'components.*.technicalRef' => ['nullable', 'string', 'max:500'],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'components.*.materialId.required' => 'Choisissez un matériau',
            'components.*.materialId.exists' => 'Ce matériau n’existe pas.',
            'components.*.quantityPerUnit.required' => 'Quantité requise',
            'components.*.quantityPerUnit.numeric' => 'Quantité invalide',
            'components.*.quantityPerUnit.gt' => 'Quantité invalide',
            'components.*.quantityPerUnit.max' => 'Quantité invalide',
            'components.*.lossPct.required' => 'Perte requise (0 si aucune)',
            'components.*.lossPct.numeric' => 'Perte invalide (0 à 100)',
            'components.*.lossPct.min' => 'Perte invalide (0 à 100)',
            'components.*.lossPct.max' => 'Perte invalide (0 à 100)',
        ];
    }

    /** Un matériau ne figure qu'une fois dans une recette. */
    public function withValidator(Validator $validator): void
    {
        $validator->after(function (Validator $validator): void {
            if ($validator->errors()->isNotEmpty()) {
                return;
            }
            $seen = [];
            foreach ($this->validated()['components'] as $i => $c) {
                if (isset($seen[$c['materialId']])) {
                    $validator->errors()->add("components.{$i}.materialId", 'Ce matériau est déjà dans la recette');
                }
                $seen[$c['materialId']] = true;
            }
        });
    }

    /**
     * Composants prêts pour la base : quantités à trois décimales, pertes à deux.
     *
     * @return list<array{material_id: string, quantity_per_unit: float, loss_pct: float, technical_ref: string|null}>
     */
    public function toComponents(): array
    {
        return array_map(static fn (array $c): array => [
            'material_id' => $c['materialId'],
            'quantity_per_unit' => round((float) $c['quantityPerUnit'], 3),
            'loss_pct' => round((float) $c['lossPct'], 2),
            'technical_ref' => ($c['technicalRef'] ?? null) !== null && $c['technicalRef'] !== '' ? $c['technicalRef'] : null,
        ], array_values($this->validated()['components']));
    }
}
