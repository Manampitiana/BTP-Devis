<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api;

use App\Enums\MeasurementStatus;
use App\Http\Controllers\Controller;
use App\Http\Requests\LevelRequest;
use App\Http\Requests\RoomRequest;
use App\Http\Resources\LevelResource;
use App\Http\Resources\RoomResource;
use App\Models\Level;
use App\Models\MetreLine;
use App\Models\Project;
use App\Models\Room;
use App\Models\User;
use App\Services\AuditLogger;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/**
 * Niveaux et pièces d'un projet (métré). Tout passe par le projet : un projet hors de portée de
 * l'utilisateur rend ses niveaux et ses pièces « introuvables » (404).
 *
 * Règles de validation d'une mesure (cahier des charges : validation humaine) :
 *  - valider ou rejeter une mesure demande le droit « valider » sur le métré ;
 *  - une mesure validée est verrouillée pour les autres : seul un validateur peut la modifier ou la supprimer.
 */
final class StructureController extends Controller
{
    private const DENIED = 'Accès refusé : votre profil n’a pas le droit d’effectuer cette action.';

    public function __construct(private readonly AuditLogger $audit)
    {
    }

    public function show(Request $request, string $project): JsonResponse
    {
        $user = $this->user($request);
        $found = $this->project($user, $project);
        $this->allow($user, 'consulter', 'metre');

        $levels = $found->levels()->orderBy('position')->get();
        $rooms = $found->rooms()->orderBy('created_at')->orderBy('name')->get();

        return response()->json(['data' => [
            'levels' => LevelResource::collection($levels)->resolve($request),
            'rooms' => RoomResource::collection($rooms)->resolve($request),
        ]]);
    }

    // ---------------------------------------------------------------- Niveaux

    public function storeLevel(LevelRequest $request, string $project): JsonResponse
    {
        $found = $this->project($this->user($request), $project);

        $level = DB::transaction(function () use ($found, $request): Level {
            // Le projet est verrouillé : deux niveaux créés en même temps ne prennent pas la même position.
            Project::query()->whereKey($found->id)->lockForUpdate()->first();
            $position = (int) Level::query()->where('project_id', $found->id)->max('position') + 1;

            $level = new Level();
            $level->fill(['name' => $request->validated('name')]);
            $level->forceFill(['project_id' => $found->id, 'position' => $position])->save();

            return $level;
        });

        $this->audit->record('niveau.cree', 'Niveau '.$level->name.' ajouté au projet '.$found->reference, $found->reference);

        return response()->json(['data' => (new LevelResource($level->refresh()))->resolve($request)], 201);
    }

    public function updateLevel(LevelRequest $request, string $level): JsonResponse
    {
        $found = $this->level($this->user($request), $level);

        $found->update(['name' => $request->validated('name')]);
        $this->audit->record('niveau.modifie', 'Niveau '.$found->name.' renommé', $found->project->reference);

        return response()->json(['data' => (new LevelResource($found->refresh()))->resolve($request)]);
    }

    /** Un niveau qui contient encore des pièces ne se supprime pas. */
    public function destroyLevel(Request $request, string $level): Response
    {
        $user = $this->user($request);
        $found = $this->level($user, $level);
        $this->allow($user, 'modifier', 'projects');

        if ($found->rooms()->exists()) {
            throw ValidationException::withMessages([
                'level' => ['Ce niveau contient encore des pièces. Déplacez-les ou supprimez-les d’abord.'],
            ]);
        }

        $reference = $found->project->reference;
        $name = $found->name;
        $found->delete();
        $this->audit->record('niveau.supprime', 'Niveau '.$name.' supprimé', $reference);

        return response()->noContent();
    }

    // ----------------------------------------------------------------- Pièces

    public function storeRoom(RoomRequest $request, string $project): JsonResponse
    {
        $user = $this->user($request);
        $found = $this->project($user, $project);
        $data = $request->toData();

        $this->assertLevelInProject($found, $data['level_id']);
        $this->assertMayDecide($user, $data['status'], null);

        $room = new Room();
        $room->fill($this->fillable($data));
        $this->stamp($room, $found, $data, $user, null);
        $room->save();

        $this->audit->record('piece.cree', 'Pièce '.$room->name.' ajoutée au projet '.$found->reference, $found->reference);

        return response()->json(['data' => (new RoomResource($room->refresh()))->resolve($request)], 201);
    }

    public function updateRoom(RoomRequest $request, string $room): JsonResponse
    {
        $user = $this->user($request);
        $found = $this->room($user, $room);
        $data = $request->toData();

        $this->assertNotLocked($user, $found);
        $this->assertLevelInProject($found->project, $data['level_id']);
        $previous = $found->status;
        $this->assertMayDecide($user, $data['status'], $previous);

        $found->fill($this->fillable($data));
        $this->stamp($found, $found->project, $data, $user, $previous);
        $found->save();

        $reference = $found->project->reference;
        $this->audit->record('piece.modifie', 'Pièce '.$found->name.' modifiée', $reference);
        if ($previous !== $found->status) {
            $this->audit->record(
                'mesure.statut',
                'Mesure de la pièce '.$found->name.' : '.$previous->value.' vers '.$found->status->value,
                $reference,
            );
        }

        return response()->json(['data' => (new RoomResource($found->refresh()))->resolve($request)]);
    }

    public function destroyRoom(Request $request, string $room): Response
    {
        $user = $this->user($request);
        $found = $this->room($user, $room);
        $this->allow($user, 'modifier', 'metre');
        $this->assertNotLocked($user, $found);

        // Les lignes de métré gardent un instantané de leur calcul, mais restent rattachées à la pièce.
        if (MetreLine::query()->where('room_id', $found->id)->exists()) {
            throw ValidationException::withMessages([
                'room' => ['Cette pièce est utilisée par des lignes de métré. Supprimez-les d’abord.'],
            ]);
        }

        $reference = $found->project->reference;
        $name = $found->name;
        $found->delete();
        $this->audit->record('piece.supprime', 'Pièce '.$name.' supprimée', $reference);

        return response()->noContent();
    }

    // ---------------------------------------------------------------- Règles

    /** La pièce reste dans son projet : le niveau choisi doit appartenir au même projet. */
    private function assertLevelInProject(Project $project, string $levelId): void
    {
        if (! Level::query()->whereKey($levelId)->where('project_id', $project->id)->exists()) {
            throw ValidationException::withMessages(['levelId' => ['Ce niveau n’appartient pas à ce projet.']]);
        }
    }

    /** Valider ou rejeter une mesure est une décision humaine : droit « valider ». */
    private function assertMayDecide(User $user, MeasurementStatus $to, ?MeasurementStatus $from): void
    {
        if ($to->isDecision() && $to !== $from && ! $user->hasPermission('valider', 'metre')) {
            abort(403, 'Seules les personnes autorisées peuvent valider ou rejeter une mesure.');
        }
    }

    /**
     * Champs de la pièce assignables en masse ; le niveau, le statut et la traçabilité sont posés à part.
     *
     * @param  array<string, mixed>  $data
     * @return array<string, mixed>
     */
    private function fillable(array $data): array
    {
        return Arr::only($data, ['name', 'length', 'width', 'height', 'openings', 'source', 'source_note']);
    }

    /** Une mesure validée est verrouillée pour ceux qui n'ont pas le droit de valider. */
    private function assertNotLocked(User $user, Room $room): void
    {
        if ($room->status === MeasurementStatus::Validee && ! $user->hasPermission('valider', 'metre')) {
            abort(403, 'Cette mesure est validée : seule une personne autorisée peut la modifier ou la supprimer.');
        }
    }

    /**
     * Traçabilité : auteur et date de la dernière saisie, validation (qui, quand). La date de validation
     * ne bouge pas tant que la mesure reste validée.
     *
     * @param  array<string, mixed>  $data
     */
    private function stamp(Room $room, Project $project, array $data, User $user, ?MeasurementStatus $previous): void
    {
        /** @var MeasurementStatus $status */
        $status = $data['status'];
        $stillValidated = $previous === MeasurementStatus::Validee && $status === MeasurementStatus::Validee;

        $room->forceFill([
            'project_id' => $project->id,
            'level_id' => $data['level_id'],
            'status' => $status,
            'recorded_by' => $user->id,
            'recorded_by_name' => $user->name,
            'recorded_at' => now(),
        ]);

        if ($status !== MeasurementStatus::Validee) {
            $room->forceFill(['validated_at' => null, 'validated_by' => null]);
        } elseif (! $stillValidated) {
            $room->forceFill(['validated_at' => now(), 'validated_by' => $user->id]);
        }
    }

    // ------------------------------------------------------------- Recherches

    private function allow(User $user, string $action, string $resource): void
    {
        abort_unless($user->hasPermission($action, $resource), 403, self::DENIED);
    }

    private function project(User $user, string $id): Project
    {
        abort_unless(Str::isUuid($id), 404);

        return Project::query()->visibleTo($user)->findOrFail($id);
    }

    private function level(User $user, string $id): Level
    {
        abort_unless(Str::isUuid($id), 404);

        return Level::query()
            ->whereIn('project_id', Project::query()->visibleTo($user)->select('id'))
            ->with('project')
            ->findOrFail($id);
    }

    private function room(User $user, string $id): Room
    {
        abort_unless(Str::isUuid($id), 404);

        return Room::query()
            ->whereIn('project_id', Project::query()->visibleTo($user)->select('id'))
            ->with('project')
            ->findOrFail($id);
    }

    private function user(Request $request): User
    {
        /** @var User $user */
        $user = $request->user();

        return $user;
    }
}
