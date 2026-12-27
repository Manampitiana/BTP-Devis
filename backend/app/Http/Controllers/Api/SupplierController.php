<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\SupplierRequest;
use App\Http\Resources\SupplierResource;
use App\Models\Supplier;
use App\Services\AuditLogger;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;

/**
 * Fournisseurs. Lecture : droit « consulter » le catalogue ; désactivation : « modifier »
 * (middleware RequirePermission sur les routes) ; création et modification : voir SupplierRequest.
 */
final class SupplierController extends Controller
{
    public function __construct(private readonly AuditLogger $audit)
    {
    }

    public function index(Request $request): JsonResponse
    {
        $suppliers = Supplier::query()
            ->when(! $request->boolean('includeInactive'), fn (Builder $q) => $q->where('active', true))
            ->orderBy('name')
            ->get();

        return response()->json(['data' => SupplierResource::collection($suppliers)->resolve($request)]);
    }

    public function show(Request $request, string $supplier): JsonResponse
    {
        return response()->json(['data' => (new SupplierResource($this->find($supplier)))->resolve($request)]);
    }

    public function store(SupplierRequest $request): JsonResponse
    {
        $supplier = Supplier::query()->create($request->toData());
        $this->audit->record('fournisseur.cree', 'Fournisseur '.$supplier->name.' créé', $supplier->name);

        return response()->json(['data' => (new SupplierResource($supplier->refresh()))->resolve($request)], 201);
    }

    public function update(SupplierRequest $request, string $supplier): JsonResponse
    {
        $found = $this->find($supplier);
        $found->update($request->toData());
        $this->audit->record('fournisseur.modifie', 'Fournisseur '.$found->name.' modifié', $found->name);

        return response()->json(['data' => (new SupplierResource($found->refresh()))->resolve($request)]);
    }

    /** Désactive ou réactive : les prix déjà saisis gardent leur fournisseur, mais il n'en reçoit plus de nouveaux. */
    public function setActive(Request $request, string $supplier): JsonResponse
    {
        $request->validate(['active' => ['required', 'boolean']]);
        $active = $request->boolean('active');

        $found = $this->find($supplier);
        $found->forceFill(['active' => $active])->save();
        $this->audit->record(
            $active ? 'fournisseur.active' : 'fournisseur.desactive',
            'Fournisseur '.$found->name.($active ? ' réactivé' : ' désactivé'),
            $found->name,
        );

        return response()->json(['data' => (new SupplierResource($found->refresh()))->resolve($request)]);
    }

    private function find(string $id): Supplier
    {
        abort_unless(Str::isUuid($id), 404);

        return Supplier::query()->findOrFail($id);
    }
}
