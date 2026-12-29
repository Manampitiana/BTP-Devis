<?php

declare(strict_types=1);

namespace App\Http\Controllers\Api;

use App\Enums\ProjectStatus;
use App\Enums\Role;
use App\Http\Controllers\Controller;
use App\Models\Attachment;
use App\Models\Expense;
use App\Models\Payment;
use App\Models\User;
use App\Services\AuditLogger;
use App\Support\Uploads;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\StreamedResponse;

/**
 * Justificatifs de dépenses et preuves de paiement. Droits : ceux de la dépense ou du paiement ;
 * supprimer une preuve de paiement exige « valider ». Les comptes « client » n'y ont pas accès.
 */
final class AttachmentController extends Controller
{
    private const MAX_PER_OWNER = 10;

    public function __construct(private readonly AuditLogger $audit)
    {
    }

    public function index(Request $request, string $owner): JsonResponse
    {
        [$type, $id] = $this->owner($request, $owner, 'consulter');
        $files = Attachment::query()->where('owner_type', $type)->where('owner_id', $id)->orderByDesc('created_at')->get();

        return response()->json(['data' => $files->map(self::present(...))->values()]);
    }

    public function store(Request $request, string $owner): JsonResponse
    {
        [$type, $id, $label] = $this->owner($request, $owner, 'ajouter');
        $upload = $request->validate(['file' => Uploads::rules()], Uploads::messages())['file'];

        abort_if(
            Attachment::query()->where('owner_type', $type)->where('owner_id', $id)->count() >= self::MAX_PER_OWNER,
            Response::HTTP_UNPROCESSABLE_ENTITY,
            'Nombre maximal de fichiers atteint.',
        );
        $path = $upload->store('attachments/'.$type.'/'.$id, 'local');
        abort_if($path === false, Response::HTTP_INTERNAL_SERVER_ERROR);

        /** @var User $user */
        $user = $request->user();
        $file = new Attachment();
        $file->forceFill([
            'owner_type' => $type,
            'owner_id' => $id,
            'name' => Uploads::displayName($upload),
            'size' => (int) $upload->getSize(),
            'path' => $path,
            'uploaded_by' => $user->name,
        ])->save();
        $this->audit->record($type === 'expense' ? 'depense.fichier' : 'paiement.fichier', 'Fichier « '.$file->name.' » ajouté : '.$label, null);

        return response()->json(['data' => self::present($file)], 201);
    }

    public function download(Request $request, string $owner, string $file): StreamedResponse
    {
        [$type, $id] = $this->owner($request, $owner, 'consulter');
        $found = $this->file($type, $id, $file);
        abort_unless(Storage::disk('local')->exists($found->path), 404);

        return Storage::disk('local')->download($found->path, Str::ascii($found->name), ['X-Content-Type-Options' => 'nosniff']);
    }

    public function destroy(Request $request, string $owner, string $file): Response
    {
        [$type, $id, $label] = $this->owner($request, $owner, 'retirer');
        $found = $this->file($type, $id, $file);
        $found->delete();
        Storage::disk('local')->delete($found->path);
        $this->audit->record($type === 'expense' ? 'depense.fichier' : 'paiement.fichier', 'Fichier « '.$found->name.' » supprimé : '.$label, null);

        return response()->noContent();
    }

    /**
     * Retrouve la dépense ou le paiement dans ce que l'utilisateur peut voir, puis contrôle le droit demandé.
     *
     * @return array{0: string, 1: string, 2: string} type, identifiant, libellé pour le journal
     */
    private function owner(Request $request, string $id, string $intent): array
    {
        /** @var User $user */
        $user = $request->user();
        abort_if($user->role === Role::Client, Response::HTTP_FORBIDDEN);
        abort_unless(Str::isUuid($id), 404);

        if ($request->route()?->defaults['kind'] === 'expense') {
            $action = $intent === 'consulter' ? 'consulter' : 'modifier';
            abort_unless($user->hasPermission($action, 'expenses'), Response::HTTP_FORBIDDEN);
            $expense = Expense::query()->visibleTo($user)->findOrFail($id);
            abort_if($intent !== 'consulter' && $expense->project?->status === ProjectStatus::Archive, Response::HTTP_UNPROCESSABLE_ENTITY, 'Ce projet est archivé.');

            return ['expense', $expense->id, 'dépense « '.$expense->label.' »'];
        }

        $action = ['consulter' => 'consulter', 'ajouter' => 'creer', 'retirer' => 'valider'][$intent];
        abort_unless($user->hasPermission($action, 'payments'), Response::HTTP_FORBIDDEN);
        $payment = Payment::query()->whereHas('invoice', fn ($q) => $q->visibleTo($user))->findOrFail($id);

        return ['payment', $payment->id, 'paiement de '.$payment->amount.' Ar'];
    }

    private function file(string $type, string $ownerId, string $id): Attachment
    {
        abort_unless(Str::isUuid($id), 404);

        return Attachment::query()->where('owner_type', $type)->where('owner_id', $ownerId)->findOrFail($id);
    }

    /** @return array<string, mixed> */
    private static function present(Attachment $file): array
    {
        return [
            'id' => $file->id,
            'name' => $file->name,
            'size' => (int) $file->size,
            'uploadedBy' => $file->uploaded_by,
            'createdAt' => $file->created_at?->toIso8601String(),
        ];
    }
}
