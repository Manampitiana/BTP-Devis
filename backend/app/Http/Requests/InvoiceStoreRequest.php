<?php

declare(strict_types=1);

namespace App\Http\Requests;

use App\Enums\InvoiceKind;
use App\Models\User;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

/** Création d'une facture (POST). Seule la SAISIE est lue : numéro, références du devis et statut sont posés par le serveur. */
final class InvoiceStoreRequest extends FormRequest
{
    public function authorize(): bool
    {
        $user = $this->user();

        return $user instanceof User && $user->hasPermission('creer', 'invoices');
    }

    /**
     * @return array<string, list<mixed>>
     */
    public function rules(): array
    {
        return [
            // « bail » : un identifiant qui n'est pas un UUID n'interroge jamais la base.
            'estimateId' => ['bail', 'required', 'uuid', Rule::exists('estimates', 'id')],
            'kind' => ['required', Rule::enum(InvoiceKind::class)],
            'amount' => ['required', 'integer', 'min:1', 'max:100000000000000'],
            'label' => ['nullable', 'string', 'max:190'],
            'notes' => ['nullable', 'string', 'max:2000'],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'estimateId.required' => 'Choisissez un devis.',
            'estimateId.exists' => 'Devis introuvable.',
            'kind.required' => 'Choisissez le type de facture.',
            'kind.enum' => 'Type de facture invalide.',
            'amount.required' => 'Le montant doit être un entier positif.',
            'amount.integer' => 'Le montant doit être un entier positif.',
            'amount.min' => 'Le montant doit être un entier positif.',
            'amount.max' => 'Montant trop élevé : vérifiez la saisie.',
            'label.max' => 'Le libellé est trop long (190 caractères au plus).',
            'notes.max' => 'Les notes sont trop longues (2000 caractères au plus).',
        ];
    }
}
