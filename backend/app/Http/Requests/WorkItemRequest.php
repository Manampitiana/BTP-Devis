<?php

declare(strict_types=1);

namespace App\Http\Requests;

use App\Enums\Unit;
use App\Models\User;
use App\Models\WorkCategory;
use App\Models\WorkItem;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Validator;

/**
 * Création (POST) et modification (PUT) d'un ouvrage. Mêmes règles que le formulaire du frontend
 * (src/features/works/schema.ts). La recette, son statut et son activation n'en font pas partie.
 */
final class WorkItemRequest extends FormRequest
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
        $route = $this->route('item');
        $ignored = is_string($route) && Str::isUuid($route) ? $route : null;

        return [
            'code' => ['bail', 'required', 'string', 'min:2', 'max:12', Rule::unique('work_items', 'code')->ignore($ignored)],
            'name' => ['required', 'string', 'min:3', 'max:190'],
            // « bail » : un identifiant qui n'est pas un UUID n'interroge jamais la base.
            'categoryId' => ['bail', 'required', 'uuid', Rule::exists('work_categories', 'id')],
            'unit' => ['required', Rule::enum(Unit::class)],
            'measureMethod' => ['required', 'string', 'min:10', 'max:2000'],
            'structural' => ['required', 'boolean'],
            'description' => ['nullable', 'string', 'max:5000'],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'code.required' => 'Code de 2 à 12 caractères',
            'code.min' => 'Code de 2 à 12 caractères',
            'code.max' => 'Code de 2 à 12 caractères',
            'code.unique' => 'Ce code est déjà utilisé par un autre ouvrage.',
            'name.required' => 'Saisissez la désignation de l’ouvrage',
            'name.min' => 'Saisissez la désignation de l’ouvrage',
            'categoryId.required' => 'Choisissez un lot',
            'categoryId.exists' => 'Ce lot n’existe pas.',
            'measureMethod.required' => 'Décrivez la méthode de métré (au moins une phrase courte)',
            'measureMethod.min' => 'Décrivez la méthode de métré (au moins une phrase courte)',
        ];
    }

    /** Un ouvrage ne se range pas dans un lot désactivé (sauf s'il y est déjà). */
    public function withValidator(Validator $validator): void
    {
        $validator->after(function (Validator $validator): void {
            $categoryId = $this->input('categoryId');
            if (! is_string($categoryId) || $validator->errors()->has('categoryId')) {
                return;
            }
            $route = $this->route('item');
            $current = $this->isMethod('POST') || ! is_string($route) || ! Str::isUuid($route)
                ? null
                : WorkItem::query()->find($route)?->category_id;
            if ($categoryId !== $current && WorkCategory::query()->whereKey($categoryId)->where('active', false)->exists()) {
                $validator->errors()->add('categoryId', 'Ce lot est désactivé : choisissez un lot actif.');
            }
        });
    }

    /**
     * @return array<string, mixed>
     */
    public function toData(): array
    {
        $v = $this->validated();

        return [
            'code' => $v['code'],
            'name' => $v['name'],
            'category_id' => $v['categoryId'],
            'unit' => $v['unit'],
            'measure_method' => $v['measureMethod'],
            'structural' => (bool) $v['structural'],
            'description' => $v['description'] ?? null,
        ];
    }
}
