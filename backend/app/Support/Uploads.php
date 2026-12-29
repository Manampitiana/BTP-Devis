<?php

declare(strict_types=1);

namespace App\Support;

use Illuminate\Http\UploadedFile;
use Illuminate\Support\Str;

/** Règles communes aux fichiers envoyés (fichiers de projet, justificatifs, preuves de paiement). */
final class Uploads
{
    /** @return list<string> Le type est vérifié sur le contenu du fichier, pas seulement sur son nom. */
    public static function rules(): array
    {
        return ['required', 'file', 'max:10240', 'mimetypes:application/pdf,image/jpeg,image/png', 'extensions:pdf,jpg,jpeg,png'];
    }

    /** @return array<string, string> */
    public static function messages(): array
    {
        return [
            'file.required' => 'Choisissez un fichier.',
            'file.uploaded' => 'Le serveur a refusé le fichier : il dépasse la taille autorisée par PHP.',
            'file.max' => 'Le fichier dépasse 10 Mo.',
            'file.mimetypes' => 'Seuls les fichiers PDF, JPG et PNG sont acceptés.',
            'file.extensions' => 'Seuls les fichiers PDF, JPG et PNG sont acceptés.',
        ];
    }

    /** Nom d'origine, nettoyé : il ne sert qu'à l'affichage (le stockage utilise un nom aléatoire). */
    public static function displayName(UploadedFile $file): string
    {
        return Str::limit(preg_replace('/[\x00-\x1F\x7F\/\\\\]+/u', '_', $file->getClientOriginalName()) ?: 'fichier', 180, '');
    }
}
