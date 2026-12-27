<?php

declare(strict_types=1);

namespace App\Http\Requests;

use App\Models\User;
use Illuminate\Foundation\Http\FormRequest;

/** Modification d'un brouillon de facture (PUT). Le type et le devis ne changent pas. */
final class InvoiceUpdateRequest extends FormRequest
{
    public function authorize(): bool
    {
        $user = $this->user();

        return $user instanceof User && $user->hasPermission('modifier', 'invoices');
    }

    /**
     * @return array<string, list<mixed>>
     */
    public function rules(): array
    {
        return [
            'label' => ['required', 'string', 'min:2', 'max:190'],
            'amount' => ['required', 'integer', 'min:1', 'max:100000000000000'],
            'issueDate' => ['nullable', 'date_format:Y-m-d'],
            'dueDate' => ['nullable', 'date_format:Y-m-d'],
            'notes' => ['nullable', 'string', 'max:2000'],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'label.required' => 'Le libellé est manquant.',
            'label.min' => 'Le libellé est manquant.',
            'label.max' => 'Le libellé est trop long (190 caractères au plus).',
            'amount.required' => 'Le montant doit être un entier positif.',
            'amount.integer' => 'Le montant doit être un entier positif.',
            'amount.min' => 'Le montant doit être un entier positif.',
            'amount.max' => 'Montant trop élevé : vérifiez la saisie.',
            'issueDate.date_format' => 'Date d’émission invalide (AAAA-MM-JJ).',
            'dueDate.date_format' => 'Date d’échéance invalide (AAAA-MM-JJ).',
            'notes.max' => 'Les notes sont trop longues (2000 caractères au plus).',
        ];
    }
}
