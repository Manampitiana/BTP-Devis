<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api;

use App\Enums\Role;
use App\Http\Controllers\Controller;
use App\Models\Project;
use App\Models\ProjectFile;
use App\Models\User;
use App\Services\AuditLogger;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Symfony\Component\HttpFoundation\StreamedResponse;

/**
 * Fichiers joints d'un projet. Ils sont privés : aucun lien public, chaque téléchargement vérifie les droits.
 * Les comptes « client » n'y ont pas accès (le partage de documents avec le client n'existe pas encore).
 */
final class ProjectFileController extends Controller
{
    private const MAX_KILOBYTES = 10240;

    private const MAX_PER_PROJECT = 200;

    public function __construct(private readonly AuditLogger $audit)
    {
    }

    public function index(Request $request, string $project): JsonResponse
    {
        $found = $this->project($request, $project);
        $files = ProjectFile::query()->where('project_id', $found->id)->orderByDesc('created_at')->get();

        return response()->json(['data' => $files->map(self::present(...))->values()]);
    }

    public function store(Request $request, string $project): JsonResponse
    {
        $found = $this->project($request, $project);
        Gate::authorize('update', $found);

        // Le type est vérifié sur le contenu du fichier, pas seulement sur son nom.
        $data = $request->validate([
            'file' => ['required', 'file', 'max:'.self::MAX_KILOBYTES, 'mimetypes:application/pdf,image/jpeg,image/png', 'extensions:pdf,jpg,jpeg,png'],
            'category' => ['required', Rule::in(ProjectFile::CATEGORIES)],
        ], [
            'file.required' => 'Choisissez un fichier.',
            'file.uploaded' => 'Le serveur a refusé le fichier : il dépasse la taille autorisée par PHP.',
            'file.max' => 'Le fichier dépasse 10 Mo.',
            'file.mimetypes' => 'Seuls les fichiers PDF, JPG et PNG sont acceptés.',
            'file.extensions' => 'Seuls les fichiers PDF, JPG et PNG sont acceptés.',
        ]);

        abort_if(
            ProjectFile::query()->where('project_id', $found->id)->count() >= self::MAX_PER_PROJECT,
            Response::HTTP_UNPROCESSABLE_ENTITY,
            'Ce projet a atteint le nombre maximal de fichiers.',
        );

        $upload = $data['file'];
        /** @var User $user */
        $user = $request->user();
        // Nom de stockage aléatoire : le nom d'origine ne sert qu'à l'affichage.
        $path = $upload->store('projects/'.$found->id, 'local');
        abort_if($path === false, Response::HTTP_INTERNAL_SERVER_ERROR);

        $file = new ProjectFile();
        $file->forceFill([
            'project_id' => $found->id,
            'name' => Str::limit(preg_replace('/[\x00-\x1F\x7F\/\\\\]+/u', '_', $upload->getClientOriginalName()) ?: 'fichier', 180, ''),
            'category' => $data['category'],
            'mime' => (string) $upload->getMimeType(),
            'size' => (int) $upload->getSize(),
            'path' => $path,
            'uploaded_by' => $user->name,
        ])->save();

        $this->audit->record('projet.fichier', 'Fichier « '.$file->name.' » ajouté au projet '.$found->reference, $found->reference);

        return response()->json(['data' => self::present($file)], 201);
    }

    public function download(Request $request, string $project, string $file): StreamedResponse
    {
        $found = $this->file($this->project($request, $project), $file);
        abort_unless(Storage::disk('local')->exists($found->path), 404);

        return Storage::disk('local')->download($found->path, Str::ascii($found->name), ['X-Content-Type-Options' => 'nosniff']);
    }

    public function destroy(Request $request, string $project, string $file): Response
    {
        $parent = $this->project($request, $project);
        Gate::authorize('update', $parent);
        $found = $this->file($parent, $file);

        $found->delete();
        Storage::disk('local')->delete($found->path);
        $this->audit->record('projet.fichier', 'Fichier « '.$found->name.' » supprimé du projet '.$parent->reference, $parent->reference);

        return response()->noContent();
    }

    private function project(Request $request, string $id): Project
    {
        abort_unless(Str::isUuid($id), 404);
        /** @var User $user */
        $user = $request->user();
        $project = Project::query()->visibleTo($user)->findOrFail($id);
        Gate::authorize('view', $project);
        abort_if($user->role === Role::Client, Response::HTTP_FORBIDDEN);

        return $project;
    }

    private function file(Project $project, string $id): ProjectFile
    {
        abort_unless(Str::isUuid($id), 404);

        return ProjectFile::query()->where('project_id', $project->id)->findOrFail($id);
    }

    /** @return array<string, mixed> */
    private static function present(ProjectFile $file): array
    {
        return [
            'id' => $file->id,
            'name' => $file->name,
            'category' => $file->category,
            'size' => (int) $file->size,
            'uploadedBy' => $file->uploaded_by,
            'createdAt' => $file->created_at?->toIso8601String(),
        ];
    }
}
