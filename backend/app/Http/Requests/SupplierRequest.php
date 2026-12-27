<?php

declare(strict_types=1);

namespace App\Http\Requests;

use App\Models\User;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

/**
 * Création (POST) et modification (PUT) d'un fournisseur. Droits du catalogue : « créer » ou « modifier ».
 * Le nom est unique sans tenir compte de la casse ni des accents.
 */
final class SupplierRequest extends FormRequest
{
    public function authorize(): bool
    {
        $user = $this->user();

        return $user instanceof User
            && $user->hasPermission($this->isMethod('POST') ? 'creer' : 'modifier', 'catalog');
    }

    /**
     * @return array<string, list<mixed>>
     */
    public function rules(): array
    {
        // Un identifiant qui n'est pas un UUID n'interroge jamais la base (le contrôleur répondra 404).
        $route = $this->route('supplier');
        $ignored = is_string($route) && Str::isUuid($route) ? $route : null;

        return [
            'name' => ['bail', 'required', 'string', 'min:2', 'max:190', Rule::unique('suppliers', 'name')->ignore($ignored)],
            'contactName' => ['nullable', 'string', 'max:190'],
            'phone' => ['nullable', 'string', 'max:40'],
            'email' => ['nullable', 'string', 'email', 'max:190'],
            'address' => ['nullable', 'string', 'max:500'],
            'region' => ['nullable', 'string', 'max:100'],
            'deliveryTerms' => ['nullable', 'string', 'max:2000'],
            'products' => ['nullable', 'string', 'max:2000'],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'name.required' => 'Saisissez le nom du fournisseur',
            'name.min' => 'Saisissez le nom du fournisseur',
            'name.unique' => 'Un fournisseur porte déjà ce nom.',
            'email.email' => 'Adresse e-mail invalide',
        ];
    }

    /**
     * @return array<string, string|null>
     */
    public function toData(): array
    {
        $v = $this->validated();

        return [
            'name' => $v['name'],
            'contact_name' => $v['contactName'] ?? null,
            'phone' => $v['phone'] ?? null,
            'email' => $v['email'] ?? null,
            'address' => $v['address'] ?? null,
            'region' => $v['region'] ?? null,
            'delivery_terms' => $v['deliveryTerms'] ?? null,
            'products' => $v['products'] ?? null,
        ];
    }
}
