<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\LaborRateRequest;
use App\Http\Resources\LaborRateResource;
use App\Models\LaborRate;
use App\Services\AuditLogger;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

/**
 * Tarifs de main-d'œuvre. Lecture : droit « consulter » le catalogue ; activation : « modifier »
 * (middleware RequirePermission sur les routes) ; création et modification : voir LaborRateRequest.
 * Les montants ne sont pas écrits dans le journal.
 */
final class LaborRateController extends Controller
{
    public function __construct(private readonly AuditLogger $audit)
    {
    }

    public function index(Request $request): JsonResponse
    {
        $rates = LaborRate::query()
            ->when(! $request->boolean('includeInactive'), fn (Builder $q) => $q->where('active', true))
            ->orderBy('name')
            ->get();

        return response()->json(['data' => LaborRateResource::collection($rates)->resolve($request)]);
    }

    public function store(LaborRateRequest $request): JsonResponse
    {
        $rate = new LaborRate();
        $rate->fill($request->toData());
        $rate->forceFill(['active' => true, 'is_demo' => false, 'last_changed_at' => now()])->save();

        $this->audit->record('tarif.cree', 'Tarif '.$rate->name.' créé', $rate->name);

        return response()->json(['data' => (new LaborRateResource($rate->refresh()))->resolve($request)], 201);
    }

    public function update(LaborRateRequest $request, string $rate): JsonResponse
    {
        $found = $this->find($rate);
        $found->fill($request->toData());
        $found->forceFill(['last_changed_at' => now()])->save();

        $this->audit->record('tarif.modifie', 'Tarif '.$found->name.' modifié', $found->name);

        return response()->json(['data' => (new LaborRateResource($found->refresh()))->resolve($request)]);
    }

    public function setActive(Request $request, string $rate): JsonResponse
    {
        $request->validate(['active' => ['required', 'boolean']]);
        $active = $request->boolean('active');

        $found = $this->find($rate);
        $found->forceFill(['active' => $active])->save();
        $this->audit->record(
            $active ? 'tarif.active' : 'tarif.desactive',
            'Tarif '.$found->name.($active ? ' réactivé' : ' désactivé'),
            $found->name,
        );

        return response()->json(['data' => (new LaborRateResource($found->refresh()))->resolve($request)]);
    }

    private function find(string $id): LaborRate
    {
        abort_unless(Str::isUuid($id), 404);

        return LaborRate::query()->findOrFail($id);
    }
}
