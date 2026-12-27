<?php

declare(strict_types=1);

namespace App\Http\Requests;

use App\Models\User;
use Illuminate\Foundation\Http\FormRequest;

/**
 * Profil de l'entreprise (PUT). Mêmes règles que le formulaire du frontend (src/pages/SettingsPage.tsx). Le contenu
 * REMPLACE le profil : un champ facultatif omis est effacé. Seul l'administrateur y a droit (« administrer » les
 * paramètres).
 */
final class OrganizationRequest extends FormRequest
{
    public function authorize(): bool
    {
        $user = $this->user();

        return $user instanceof User && $user->hasPermission('administrer', 'settings');
    }

    /**
     * @return array<string, list<mixed>>
     */
    public function rules(): array
    {
        return [
            'name' => ['required', 'string', 'min:2', 'max:190'],
            'address' => ['required', 'string', 'min:3', 'max:255'],
            'phone' => ['nullable', 'string', 'max:50'],
            'email' => ['nullable', 'email', 'max:190'],
            'nif' => ['nullable', 'string', 'max:50'],
            'stat' => ['nullable', 'string', 'max:50'],
            'footerNote' => ['nullable', 'string', 'max:1000'],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'name.required' => 'Saisissez le nom de l’entreprise',
            'name.min' => 'Saisissez le nom de l’entreprise',
            'name.max' => 'Le nom de l’entreprise est trop long (190 caractères au plus).',
            'address.required' => 'Saisissez l’adresse',
            'address.min' => 'Saisissez l’adresse',
            'address.max' => 'L’adresse est trop longue (255 caractères au plus).',
            'phone.max' => 'Le numéro de téléphone est trop long (50 caractères au plus).',
            'email.email' => 'Adresse e-mail invalide',
            'email.max' => 'L’adresse e-mail est trop longue (190 caractères au plus).',
            'nif.max' => 'Le NIF est trop long (50 caractères au plus).',
            'stat.max' => 'Le STAT est trop long (50 caractères au plus).',
            'footerNote.max' => 'La mention de pied de page est trop longue (1000 caractères au plus).',
        ];
    }
}
