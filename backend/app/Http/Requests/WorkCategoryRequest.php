<?php

declare(strict_types=1);

namespace App\Http\Requests;

use App\Enums\WorkPhase;
use App\Models\User;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

/**
 * Création (POST) et modification (PUT) d'un lot. Mêmes règles que le formulaire du frontend
 * (src/features/works/schema.ts). Le code est enregistré en majuscules et unique sans tenir compte de la casse.
 */
final class WorkCategoryRequest extends FormRequest
{
    public function authorize(): bool
    {
        $user = $this->user();

        return $user instanceof User
            && $user->hasPermission($this->isMethod('POST') ? 'creer' : 'modifier', 'catalog');
    }

    protected function prepareForValidation(): void
    {
        if (is_string($this->input('code'))) {
            $this->merge(['code' => Str::upper(trim($this->input('code')))]);
        }
    }

    /**
     * @return array<string, list<mixed>>
     */
    public function rules(): array
    {
        // Un identifiant qui n'est pas un UUID n'interroge jamais la base (le contrôleur répondra 404).
        $route = $this->route('category');
        $ignored = is_string($route) && Str::isUuid($route) ? $route : null;

        return [
            'code' => ['bail', 'required', 'string', 'min:2', 'max:6', Rule::unique('work_categories', 'code')->ignore($ignored)],
            'name' => ['required', 'string', 'min:2', 'max:190'],
            'phase' => ['required', Rule::enum(WorkPhase::class)],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'code.required' => 'Code de 2 à 6 caractères',
            'code.min' => 'Code de 2 à 6 caractères',
            'code.max' => 'Code de 2 à 6 caractères',
            'code.unique' => 'Ce code de lot existe déjà.',
            'name.required' => 'Saisissez le nom du lot',
            'name.min' => 'Saisissez le nom du lot',
        ];
    }

    /**
     * @return array<string, string>
     */
    public function toData(): array
    {
        $v = $this->validated();

        return ['code' => $v['code'], 'name' => $v['name'], 'phase' => $v['phase']];
    }
}
