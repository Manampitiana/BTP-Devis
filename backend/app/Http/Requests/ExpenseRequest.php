<?php

declare(strict_types=1);

namespace App\Http\Requests;

use App\Enums\CostCategory;
use App\Models\User;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

/**
 * Saisie d'une dépense (POST : droit « créer » ; PUT : droit « modifier »). Le projet vient de l'adresse, jamais du
 * corps : une dépense ne change pas de projet. Le contenu du PUT REMPLACE les champs : un champ facultatif omis est effacé.
 */
final class ExpenseRequest extends FormRequest
{
    public function authorize(): bool
    {
        $user = $this->user();

        return $user instanceof User && $user->hasPermission($this->isMethod('POST') ? 'creer' : 'modifier', 'expenses');
    }

    /**
     * @return array<string, list<mixed>>
     */
    public function rules(): array
    {
        return [
            'label' => ['required', 'string', 'min:2', 'max:190'],
            'category' => ['required', Rule::enum(CostCategory::class)],
            'lot' => ['nullable', 'string', 'max:190'],
            'amount' => ['required', 'integer', 'min:1', 'max:100000000000000'],
            'date' => ['required', 'date_format:Y-m-d'],
            'state' => ['required', Rule::in(['engage', 'depense'])],
            'supplier' => ['nullable', 'string', 'max:190'],
            'reference' => ['nullable', 'string', 'max:100'],
            'note' => ['nullable', 'string', 'max:1000'],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'label.required' => 'Saisissez le libellé',
            'label.min' => 'Saisissez le libellé',
            'label.max' => 'Le libellé est trop long (190 caractères au plus).',
            'category.required' => 'Choisissez la catégorie de coût.',
            'category.enum' => 'Catégorie de coût invalide.',
            'lot.max' => 'Le nom du lot est trop long (190 caractères au plus).',
            'amount.required' => 'Montant invalide',
            'amount.integer' => 'Montant invalide : saisissez un nombre entier d’Ariary.',
            'amount.min' => 'Montant invalide',
            'amount.max' => 'Montant trop élevé : vérifiez la saisie.',
            'date.required' => 'Date requise',
            'date.date_format' => 'Date invalide (AAAA-MM-JJ).',
            'state.required' => 'Choisissez l’état de la dépense (engagée ou dépensée).',
            'state.in' => 'État invalide : « engagée » ou « dépensée ».',
            'supplier.max' => 'Le nom du fournisseur est trop long (190 caractères au plus).',
            'reference.max' => 'La référence est trop longue (100 caractères au plus).',
            'note.max' => 'La note est trop longue (1000 caractères au plus).',
        ];
    }
}
