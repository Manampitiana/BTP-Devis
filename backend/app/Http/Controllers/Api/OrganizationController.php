<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\OrganizationRequest;
use App\Http\Resources\OrganizationResource;
use App\Models\Organization;
use App\Services\AuditLogger;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Profil de l'entreprise. Lecture : tout compte connecté, y compris le compte « client », car l'en-tête figure sur
 * les devis et les factures qu'il consulte (ce sont des informations destinées à être imprimées). Écriture :
 * l'administrateur seulement (OrganizationRequest).
 */
final class OrganizationController extends Controller
{
    public function __construct(private readonly AuditLogger $audit)
    {
    }

    public function show(Request $request): JsonResponse
    {
        return response()->json(['data' => (new OrganizationResource(Organization::current()))->resolve($request)]);
    }

    /** Le contenu remplace le profil ; il n'est plus « de démonstration » dès qu'il est enregistré. */
    public function update(OrganizationRequest $request): JsonResponse
    {
        $data = $request->validated();
        $opt = static fn (string $key): ?string => isset($data[$key]) && trim((string) $data[$key]) !== '' ? trim((string) $data[$key]) : null;

        $organization = Organization::current();
        $organization->forceFill([
            'name' => trim((string) $data['name']),
            'address' => trim((string) $data['address']),
            'phone' => $opt('phone'),
            'email' => $opt('email'),
            'nif' => $opt('nif'),
            'stat' => $opt('stat'),
            'footer_note' => $opt('footerNote'),
            'payment_instructions' => $opt('paymentInstructions'),
            'is_demo' => false,
        ] + (array_key_exists('logo', $data) ? ['logo' => $data['logo']] : []))->save();

        $this->audit->record('parametres.entreprise', 'Profil de l’entreprise modifié');

        return response()->json(['data' => (new OrganizationResource($organization))->resolve($request)]);
    }
}
