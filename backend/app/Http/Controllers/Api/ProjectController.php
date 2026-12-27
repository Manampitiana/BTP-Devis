<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api;

use App\Enums\ProjectStatus;
use App\Http\Controllers\Controller;
use App\Http\Requests\ProjectRequest;
use App\Http\Resources\ProjectResource;
use App\Models\Project;
use App\Models\User;
use App\Services\AuditLogger;
use App\Services\ProjectReference;
use App\Support\LocalDate;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

final class ProjectController extends Controller
{
    public function __construct(
        private readonly AuditLogger $audit,
        private readonly ProjectReference $references,
    ) {
    }

    public function index(Request $request): JsonResponse
    {
        Gate::authorize('viewAny', Project::class);

        $needle = trim((string) $request->query('search', ''));
        $status = ProjectStatus::tryFrom((string) $request->query('status', ''));
        $clientId = $request->query('clientId');

        $projects = Project::query()
            ->visibleTo($this->user($request))
            ->when(! $request->boolean('includeArchived'), fn (Builder $q) => $q->where('status', '!=', ProjectStatus::Archive->value))
            ->when($status !== null, fn (Builder $q) => $q->where('status', $status->value))
            ->when(is_string($clientId) && Str::isUuid($clientId), fn (Builder $q) => $q->where('client_id', $clientId))
            ->when($needle !== '', function (Builder $q) use ($needle): void {
                // Recherche sans tenir compte de la casse ni des accents (collation utf8mb4_unicode_ci).
                $like = '%'.addcslashes($needle, '%_\\').'%';
                $q->where(fn (Builder $w) => $w
                    ->where('name', 'like', $like)
                    ->orWhere('reference', 'like', $like)
                    ->orWhere('site_address', 'like', $like));
            })
            // Les plus récents d'abord : année, puis numéro compris comme un nombre (P-2026-1000 après P-2026-999).
            ->orderByRaw("SUBSTRING_INDEX(SUBSTRING_INDEX(reference, '-', 2), '-', -1) DESC")
            ->orderByRaw("CAST(SUBSTRING_INDEX(reference, '-', -1) AS UNSIGNED) DESC")
            ->get();

        return response()->json(['data' => ProjectResource::collection($projects)->resolve($request)]);
    }

    public function show(Request $request, string $project): JsonResponse
    {
        $found = $this->find($request, $project);
        Gate::authorize('view', $found);

        return response()->json(['data' => (new ProjectResource($found))->resolve($request)]);
    }

    public function store(ProjectRequest $request): JsonResponse
    {
        $project = DB::transaction(function () use ($request): Project {
            $project = new Project();
            $project->fill($request->toData());
            $project->forceFill([
                'reference' => $this->references->next(),
                'status' => ProjectStatus::Brouillon,
                'is_demo' => false,
            ])->save();

            return $project;
        });

        $this->audit->record('projet.cree', 'Projet '.$project->reference.' créé', $project->reference);

        return response()->json(['data' => (new ProjectResource($project->refresh()))->resolve($request)], 201);
    }

    public function update(ProjectRequest $request, string $project): JsonResponse
    {
        $found = $this->find($request, $project);
        Gate::authorize('update', $found);

        $found->update($request->toData());
        $this->audit->record('projet.modifie', 'Projet '.$found->reference.' modifié', $found->reference);

        return response()->json(['data' => (new ProjectResource($found->refresh()))->resolve($request)]);
    }

    /**
     * Les dates réelles suivent le statut : le début est posé au passage « en cours » (ou « terminé »)
     * et conservé ensuite ; la fin est posée à « terminé » et effacée si le projet repart.
     * La date du jour est celle de Madagascar.
     */
    public function setStatus(Request $request, string $project): JsonResponse
    {
        $data = $request->validate(['status' => ['required', Rule::enum(ProjectStatus::class)]]);
        $to = ProjectStatus::from($data['status']);

        $found = $this->find($request, $project);
        Gate::authorize('changeStatus', [$found, $to]);

        $from = $found->status;
        $today = LocalDate::today();

        if ($to === ProjectStatus::EnCours || $to === ProjectStatus::Termine) {
            $found->actual_start ??= $today;
        }
        $found->actual_end = $to === ProjectStatus::Termine ? $today : null;
        $found->forceFill(['status' => $to])->save();

        if ($from !== $to) {
            $this->audit->record(
                'projet.statut',
                'Projet '.$found->reference.' : '.$from->value.' vers '.$to->value,
                $found->reference,
            );
        }

        return response()->json(['data' => (new ProjectResource($found->refresh()))->resolve($request)]);
    }

    /** Recherche limitée à ce que l'utilisateur peut voir : hors de sa portée, le projet est « introuvable » (404). */
    private function find(Request $request, string $id): Project
    {
        abort_unless(Str::isUuid($id), 404);

        return Project::query()->visibleTo($this->user($request))->findOrFail($id);
    }

    private function user(Request $request): User
    {
        /** @var User $user */
        $user = $request->user();

        return $user;
    }
}
