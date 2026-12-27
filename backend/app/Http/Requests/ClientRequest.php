<?php

declare(strict_types=1);

namespace App\Http\Requests;

use App\Models\User;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

/**
 * Mêmes règles que le formulaire du frontend (src/features/clients/schema.ts).
 * Création (POST) et modification (PUT) partagent les règles.
 */
final class ClientRequest extends FormRequest
{
    public function authorize(): bool
    {
        $user = $this->user();

        return $user instanceof User
            && $user->hasPermission($this->isMethod('POST') ? 'creer' : 'modifier', 'clients');
    }

    /**
     * @return array<string, list<mixed>>
     */
    public function rules(): array
    {
        return [
            'type' => ['required', Rule::in(['particulier', 'entreprise'])],
            'name' => ['required', 'string', 'min:2', 'max:190'],
            'contactName' => ['nullable', 'string', 'max:190'],
            'phone' => ['nullable', 'string', 'max:40', 'required_without:email'],
            'email' => ['nullable', 'string', 'email', 'max:190', 'required_without:phone'],
            'billingAddress' => ['required', 'string', 'min:3', 'max:500'],
            'siteAddress' => ['nullable', 'string', 'max:500'],
            'nif' => ['nullable', 'string', 'max:50'],
            'stat' => ['nullable', 'string', 'max:50'],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'name.required' => 'Saisissez le nom du client',
            'name.min' => 'Saisissez le nom du client',
            'billingAddress.required' => 'Saisissez l’adresse de facturation',
            'billingAddress.min' => 'Saisissez l’adresse de facturation',
            'email.email' => 'Adresse e-mail invalide',
            'phone.required_without' => 'Indiquez au moins un téléphone ou un e-mail',
            'email.required_without' => 'Indiquez au moins un téléphone ou un e-mail',
        ];
    }

    /**
     * Données prêtes pour le modèle (snake_case). Un particulier n'a ni contact, ni NIF, ni STAT.
     *
     * @return array<string, string|null>
     */
    public function toData(): array
    {
        $v = $this->validated();
        $company = $v['type'] === 'entreprise';

        return [
            'type' => $v['type'],
            'name' => $v['name'],
            'contact_name' => $company ? ($v['contactName'] ?? null) : null,
            'phone' => $v['phone'] ?? null,
            'email' => $v['email'] ?? null,
            'billing_address' => $v['billingAddress'],
            'site_address' => $v['siteAddress'] ?? null,
            'nif' => $company ? ($v['nif'] ?? null) : null,
            'stat' => $company ? ($v['stat'] ?? null) : null,
        ];
    }
}
