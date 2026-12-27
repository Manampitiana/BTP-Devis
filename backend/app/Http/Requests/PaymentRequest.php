<?php

declare(strict_types=1);

namespace App\Http\Requests;

use App\Enums\PaymentMethod;
use App\Models\User;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

/**
 * Enregistrement d'un paiement (POST). Seul « confirmé » ou « en attente » peut être choisi à la saisie : rejeter ou
 * rembourser passe par le changement de statut (droit « valider » les paiements).
 */
final class PaymentRequest extends FormRequest
{
    public function authorize(): bool
    {
        $user = $this->user();

        return $user instanceof User && $user->hasPermission('creer', 'payments');
    }

    /**
     * @return array<string, list<mixed>>
     */
    public function rules(): array
    {
        return [
            'amount' => ['required', 'integer', 'min:1', 'max:100000000000000'],
            'date' => ['required', 'date_format:Y-m-d'],
            'method' => ['required', Rule::enum(PaymentMethod::class)],
            'reference' => ['nullable', 'string', 'max:100'],
            'note' => ['nullable', 'string', 'max:500'],
            'status' => ['required', Rule::in(['confirme', 'en_attente'])],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'amount.required' => 'Le montant doit être un entier positif',
            'amount.integer' => 'Le montant doit être un entier positif',
            'amount.min' => 'Le montant doit être un entier positif',
            'amount.max' => 'Montant trop élevé : vérifiez la saisie.',
            'date.required' => 'Indiquez la date du paiement.',
            'date.date_format' => 'Date du paiement invalide (AAAA-MM-JJ).',
            'method.required' => 'Choisissez le moyen de paiement.',
            'method.enum' => 'Moyen de paiement invalide.',
            'reference.max' => 'La référence est trop longue (100 caractères au plus).',
            'note.max' => 'La note est trop longue (500 caractères au plus).',
            'status.required' => 'Choisissez le statut du paiement.',
            'status.in' => 'À la saisie, un paiement est « confirmé » ou « en attente ».',
        ];
    }
}
