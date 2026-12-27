<?php

declare(strict_types=1);

namespace App\Http\Requests;

use App\Enums\PriceSource;
use App\Models\User;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

/**
 * Ajout d'un prix daté (droit « modifier » le catalogue). Le prix est un nombre entier d'Ariary par unité
 * d'achat. Le nom du fournisseur n'est PAS lu de la requête : il est recopié depuis la fiche, côté serveur.
 */
final class PriceRequest extends FormRequest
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
            'price' => ['required', 'integer', 'min:1', 'max:1000000000000'],
            'effectiveDate' => ['required', 'date_format:Y-m-d', 'after_or_equal:2000-01-01'],
            // « bail » : un identifiant qui n'est pas un UUID n'interroge jamais la base.
            'supplierId' => ['bail', 'nullable', 'uuid', Rule::exists('suppliers', 'id')->where('active', true)],
            'region' => ['required', 'string', 'min:2', 'max:100'],
            'source' => ['required', Rule::enum(PriceSource::class)],
            'sourceNote' => ['nullable', 'string', 'max:500'],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'price.required' => 'Prix requis',
            'price.integer' => 'Prix invalide',
            'price.min' => 'Prix invalide',
            'price.max' => 'Prix invalide',
            'effectiveDate.required' => 'Date d’effet requise',
            'effectiveDate.date_format' => 'Date invalide',
            'effectiveDate.after_or_equal' => 'Date invalide',
            'supplierId.exists' => 'Ce fournisseur n’existe pas ou n’est plus actif.',
            'region.required' => 'Indiquez la région ou la ville',
            'region.min' => 'Indiquez la région ou la ville',
        ];
    }
}
