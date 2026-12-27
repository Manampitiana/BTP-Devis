<?php

declare(strict_types=1);

namespace App\Http\Requests;

use App\Http\Requests\Concerns\ValidatesEstimateContent;
use App\Models\User;
use Illuminate\Foundation\Http\FormRequest;

/**
 * Enregistrement du contenu d'un brouillon (PUT). Le contenu est envoyé d'un bloc et REMPLACE le précédent :
 * lots, lignes, taux, validité et conditions. Aucun total n'est lu de la requête : le serveur les recalcule.
 */
final class EstimateVersionRequest extends FormRequest
{
    use ValidatesEstimateContent;

    public function authorize(): bool
    {
        $user = $this->user();

        return $user instanceof User && $user->hasPermission('modifier', 'estimates');
    }

    /**
     * @return array<string, list<mixed>>
     */
    public function rules(): array
    {
        return $this->contentRules(true) + [
            'params' => ['required', 'array'],
            'params.overheadPct' => ['required', 'numeric', 'min:0', 'max:100', 'decimal:0,2'],
            'params.discountPct' => ['required', 'numeric', 'min:0', 'max:100', 'decimal:0,2'],
            'params.taxPct' => ['required', 'numeric', 'min:0', 'max:100', 'decimal:0,2'],
            'validUntil' => ['nullable', 'date_format:Y-m-d'],
            'paymentTerms' => ['nullable', 'string', 'max:2000'],
            'exclusions' => ['nullable', 'string', 'max:2000'],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        $rate = 'Taux invalide : saisissez un pourcentage entre 0 et 100, avec 2 décimales au plus.';

        return $this->contentMessages() + [
            'params.required' => 'Les taux du devis sont requis.',
            'params.overheadPct.required' => $rate,
            'params.overheadPct.numeric' => $rate,
            'params.overheadPct.min' => $rate,
            'params.overheadPct.max' => $rate,
            'params.overheadPct.decimal' => $rate,
            'params.discountPct.required' => $rate,
            'params.discountPct.numeric' => $rate,
            'params.discountPct.min' => $rate,
            'params.discountPct.max' => $rate,
            'params.discountPct.decimal' => $rate,
            'params.taxPct.required' => $rate,
            'params.taxPct.numeric' => $rate,
            'params.taxPct.min' => $rate,
            'params.taxPct.max' => $rate,
            'params.taxPct.decimal' => $rate,
            'validUntil.date_format' => 'Date de validité invalide (AAAA-MM-JJ).',
            'paymentTerms.max' => 'Les conditions de paiement sont trop longues (2000 caractères au plus).',
            'exclusions.max' => 'Les exclusions sont trop longues (2000 caractères au plus).',
        ];
    }

    /** @return array{overheadPct: float, discountPct: float, taxPct: float} */
    public function params(): array
    {
        $p = $this->validated()['params'];

        return ['overheadPct' => (float) $p['overheadPct'], 'discountPct' => (float) $p['discountPct'], 'taxPct' => (float) $p['taxPct']];
    }
}
