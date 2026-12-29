<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Enums\Role;
use App\Models\Organization;
use App\Models\User;
use App\Notifications\ResetPasswordLink;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Notification;
use Tests\Concerns\CreatesUsers;
use Tests\TestCase;

/** Mot de passe oublié : réponse neutre, lien à usage unique, sessions fermées. */
final class PasswordResetTest extends TestCase
{
    use CreatesUsers;
    use RefreshDatabase;

    private function user(bool $active = true): User
    {
        return $this->makeUser(Role::Commercial, $active);
    }

    private function ask(string $email): string
    {
        return $this->postJson('/api/v1/auth/forgot-password', ['email' => $email])->assertOk()->json('message');
    }

    public function test_reponse_identique_et_envoi_au_seul_compte_actif(): void
    {
        Notification::fake();
        $user = $this->user();
        $suspended = $this->user(false);

        $unknown = $this->ask('personne@exemple.mg');
        $this->assertSame($unknown, $this->ask($suspended->email));
        $this->assertSame($unknown, $this->ask($user->email));
        $this->ask($user->email); // moins d'une minute après : pas de second e-mail

        Notification::assertSentToTimes($user, ResetPasswordLink::class, 1);
        Notification::assertNotSentTo($suspended, ResetPasswordLink::class);
    }

    public function test_le_lien_change_le_mot_de_passe_une_seule_fois(): void
    {
        Notification::fake();
        $user = $this->user();
        $user->createToken('spa');
        $this->ask($user->email);
        $token = '';
        Notification::assertSentTo($user, ResetPasswordLink::class, function (ResetPasswordLink $n) use (&$token, $user): bool {
            $token = $n->token;
            $mail = $n->toMail($user);

            return str_contains($mail->viewData['link'], '/reinitialiser#token=');
        });

        $body = ['email' => $user->email, 'token' => $token, 'newPassword' => 'Nouveau-passe-2027'];
        $this->postJson('/api/v1/auth/reset-password', ['newPassword' => 'court'] + $body)->assertStatus(422)->assertJsonValidationErrors('newPassword');
        $this->postJson('/api/v1/auth/reset-password', ['token' => 'faux'] + $body)->assertStatus(422)->assertJsonValidationErrors('token');
        $this->postJson('/api/v1/auth/reset-password', $body)->assertOk();

        $this->assertTrue(Hash::check('Nouveau-passe-2027', $user->refresh()->password));
        $this->assertSame(0, $user->tokens()->count());
        $this->postJson('/api/v1/auth/reset-password', $body)->assertStatus(422);
    }

    public function test_l_e_mail_part_en_html_avec_le_logo_joint(): void
    {
        config(['mail.default' => 'array']);
        (new Organization())->forceFill([
            'name' => 'Entreprise Essai',
            'address' => 'Antananarivo',
            'logo' => 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
        ])->save();
        $user = $this->user();

        $this->ask($user->email);

        $mail = app('mailer')->getSymfonyTransport()->messages()->first()->getOriginalMessage();
        $this->assertStringContainsString('Entreprise Essai', (string) $mail->getHtmlBody());
        $this->assertStringContainsString('cid:', (string) $mail->getHtmlBody());
        $this->assertStringContainsString('/reinitialiser#token=', (string) $mail->getTextBody());
        $this->assertCount(1, $mail->getAttachments());
    }
}
