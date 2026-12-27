<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\ClientRequest;
use App\Http\Resources\ClientResource;
use App\Models\Client;
use App\Models\User;
use App\Services\AuditLogger;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Str;

final class ClientController extends Controller
{
    public function __construct(private readonly AuditLogger $audit)
    {
    }

    public function index(Request $request): JsonResponse
    {
        Gate::authorize('viewAny', Client::class);

        $needle = trim((string) $request->query('search', ''));
        $type = $request->query('type');

        $clients = Client::query()
            ->visibleTo($this->user($request))
            ->when(! $request->boolean('includeArchived'), fn (Builder $q) => $q->where('archived', false))
            ->when(in_array($type, ['particulier', 'entreprise'], true), fn (Builder $q) => $q->where('type', $type))
            ->when($needle !== '', function (Builder $q) use ($needle): void {
                // Le tri et la recherche ignorent casse et accents (collation utf8mb4_unicode_ci).
                $like = '%'.addcslashes($needle, '%_\\').'%';
                $q->where(fn (Builder $w) => $w
                    ->where('name', 'like', $like)
                    ->orWhere('contact_name', 'like', $like)
                    ->orWhere('email', 'like', $like)
                    ->orWhere('phone', 'like', $like));
            })
            ->orderBy('name')
            ->get();

        return response()->json(['data' => ClientResource::collection($clients)->resolve($request)]);
    }

    public function show(Request $request, string $client): JsonResponse
    {
        $found = $this->find($request, $client);
        Gate::authorize('view', $found);

        return response()->json(['data' => (new ClientResource($found))->resolve($request)]);
    }

    public function store(ClientRequest $request): JsonResponse
    {
        $client = Client::query()->create($request->toData());
        $this->audit->record('client.cree', 'Client '.$client->name.' créé', $client->name);

        return response()->json(['data' => (new ClientResource($client->refresh()))->resolve($request)], 201);
    }

    public function update(ClientRequest $request, string $client): JsonResponse
    {
        $found = $this->find($request, $client);
        Gate::authorize('update', $found);

        $found->update($request->toData());
        $this->audit->record('client.modifie', 'Client '.$found->name.' modifié', $found->name);

        return response()->json(['data' => (new ClientResource($found->refresh()))->resolve($request)]);
    }

    /** Archive ou restaure : aucune suppression définitive. */
    public function archive(Request $request, string $client): JsonResponse
    {
        $found = $this->find($request, $client);
        Gate::authorize('archive', $found);

        $request->validate(['archived' => ['required', 'boolean']]);
        $archived = $request->boolean('archived');

        $found->forceFill(['archived' => $archived])->save();
        $this->audit->record(
            $archived ? 'client.archive' : 'client.restaure',
            'Client '.$found->name.($archived ? ' archivé' : ' restauré'),
            $found->name,
        );

        return response()->json(['data' => (new ClientResource($found->refresh()))->resolve($request)]);
    }

    /** Recherche limitée à ce que l'utilisateur peut voir : une fiche hors de sa portée est « introuvable » (404). */
    private function find(Request $request, string $id): Client
    {
        // Un identifiant qui n'a pas la forme d'un UUID ne peut correspondre à rien : 404 sans interroger la base.
        abort_unless(Str::isUuid($id), 404);

        return Client::query()->visibleTo($this->user($request))->findOrFail($id);
    }

    private function user(Request $request): User
    {
        /** @var User $user */
        $user = $request->user();

        return $user;
    }
}
