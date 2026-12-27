<?php

namespace App\Http\Requests;

use App\Enums\Role;
use App\Models\User;
use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;
use Override;

final class UserRequest extends FormRequest
{
    /**
     * Determine if the user is authorized to make this request.
     */
    public function authorize(): bool
    {
        $user = $this->user();

        return $user instanceof User && $user->hasPermission('administrer', 'users');
    }

    #[Override]
    protected function prepareForValidation()
    {
        if (is_string($this->input('email'))) {
            $this->merge(['email' => mb_strtolower(trim($this->input('email')))]);
        }
    }

    /**
     * Get the validation rules that apply to the request.
     *
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        return [
            'name' => ['required', 'string', 'min:2', 'max:190'],
            'email' => [
                'required',
                'string',
                'email',
                'max:190',
                Rule::unique('users', 'email')->ignore($this->route('user')),
            ],
            'role' => ['required', Rule::enum(Role::class)],
            'clientId' => [
                'nullable',
                'uuid',
                Rule::exists('clients', 'id'),
                Rule::requiredIf(fn(): bool => $this->input('role') === Role::Client->value),
            ]
        ];
    }

    #[Override]
    public function messages(): array
    {
        return [
            'name.required' => 'Saisissez le nom',
            'name.min' => 'Saisissez le nom',
            'email.required' => 'Saisissez l’adresse e-mail',
            'email.email' => 'Adresse e-mail invalide',
            'email.unique' => 'Un compte utilise déjà cette adresse e-mail.',
            'role.required' => 'Choisissez un profil',
            'clientId.required' => 'Un compte client doit être rattaché à un client.',
            'clientId.exists' => 'Ce client n’existe pas.',
        ];
    }

    public function toData(): array
    {
        $v = $this->validated();
        $role = Role::from($v['role']);

        return [
            'name' => $v['name'],
            'email' => $v['email'],
            'role' => $role,
            'clientId' => $role === Role::Client ? ($v['clientId'] ?? null) : null,
        ];
    }
}
