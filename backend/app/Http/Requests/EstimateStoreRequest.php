<?php

declare(strict_types=1);

namespace App\Http\Requests;

use App\Http\Requests\Concerns\ValidatesEstimateContent;
use App\Models\User;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

/**
 * Création d'un devis (POST). La version 1 démarre en brouillon, taux à 0 : aucun taux n'est imposé. Le contenu
 * initial (lots et lignes) est facultatif ; « importMetre » demande au SERVEUR de préremplir depuis le métré du projet.
 */
final class EstimateStoreRequest extends FormRequest
{
    use ValidatesEstimateContent;

    public function authorize(): bool
    {
        $user = $this->user();

        return $user instanceof User && $user->hasPermission('creer', 'estimates');
    }

    /**
     * @return array<string, list<mixed>>
     */
    public function rules(): array
    {
        return $this->contentRules(false) + [
            // « bail » : un identifiant qui n'est pas un UUID n'interroge jamais la base.
            'projectId' => ['bail', 'required', 'uuid', Rule::exists('projects', 'id')],
            'title' => ['required', 'string', 'min:2', 'max:190'],
            'importMetre' => ['sometimes', 'boolean'],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return $this->contentMessages() + [
            'projectId.required' => 'Choisissez un projet',
            'projectId.exists' => 'Ce projet n’existe pas.',
            'title.required' => 'Saisissez l’objet du devis',
            'title.min' => 'L’objet du devis est trop court.',
            'title.max' => 'L’objet du devis est trop long (190 caractères au plus).',
        ];
    }
}
