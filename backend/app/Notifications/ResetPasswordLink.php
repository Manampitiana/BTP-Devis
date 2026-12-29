<?php

declare(strict_types=1);

namespace App\Notifications;

use App\Models\Organization;
use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Notifications\Notification;

/** E-mail contenant le lien de réinitialisation : version HTML aux couleurs de l'entreprise, et version texte. */
final class ResetPasswordLink extends Notification
{
    public function __construct(public readonly string $token)
    {
    }

    /** @return list<string> */
    public function via(object $notifiable): array
    {
        return ['mail'];
    }

    public function toMail(object $notifiable): MailMessage
    {
        // Le jeton est placé après « # » : le navigateur ne l'envoie à aucun serveur (journaux d'accès).
        $link = config('btp.frontend_url').'/reinitialiser#'.http_build_query(['token' => $this->token, 'email' => $notifiable->email]);

        $organization = Organization::query()->first();

        return (new MailMessage())
            ->subject('Réinitialisation de votre mot de passe')
            ->view(['html' => 'mail.reset-password-html', 'text' => 'mail.reset-password'], [
                'name' => $notifiable->name,
                'link' => $link,
                'company' => $organization?->name ?: config('app.name'),
                'logo' => self::logo($organization?->logo),
            ]);
    }

    /**
     * Le logo est joint à l'e-mail : les messageries (dont Gmail) n'affichent pas les images en « data URI ».
     *
     * @return array{bytes: string, file: string, mime: string}|null
     */
    private static function logo(?string $dataUri): ?array
    {
        if ($dataUri === null || preg_match('#^data:(image/(png|jpeg));base64,(.+)$#D', $dataUri, $m) !== 1) {
            return null;
        }

        return ['bytes' => (string) base64_decode($m[3]), 'file' => 'logo.'.$m[2], 'mime' => $m[1]];
    }
}
