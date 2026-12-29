<!DOCTYPE html>
<html lang="fr">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
</head>
<body style="margin:0;padding:0;background:#eaeae6;font-family:Arial,Helvetica,sans-serif;color:#14233d;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#eaeae6;">
    <tr><td align="center" style="padding:32px 12px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid #d5d5cf;border-top:5px solid #14233d;">
            <tr><td style="padding:28px 32px 0;">
                @if ($logo)
                    <img src="{{ $message->embedData($logo['bytes'], $logo['file'], $logo['mime']) }}" alt="{{ $company }}" style="display:block;max-height:64px;max-width:200px;margin-bottom:12px;">
                @endif
                <div style="font-size:18px;font-weight:bold;">{{ $company }}</div>
            </td></tr>
            <tr><td style="padding:24px 32px 0;font-size:15px;line-height:1.6;">
                <h1 style="margin:0 0 16px;font-size:22px;">Réinitialisation de votre mot de passe</h1>
                <p style="margin:0 0 12px;">Bonjour {{ $name }},</p>
                <p style="margin:0;">Nous avons reçu une demande de nouveau mot de passe pour votre compte.</p>
            </td></tr>
            <tr><td align="center" style="padding:28px 32px;">
                <a href="{{ $link }}" style="display:inline-block;background:#14233d;color:#ffffff;text-decoration:none;font-size:15px;font-weight:bold;padding:14px 28px;border-radius:3px;">Choisir un nouveau mot de passe</a>
            </td></tr>
            <tr><td style="padding:0 32px 24px;font-size:13px;line-height:1.6;color:#55606f;">
                <p style="margin:0 0 12px;">Ce lien est valable 60 minutes et ne sert qu’une seule fois.</p>
                <p style="margin:0 0 12px;">Si vous n’êtes pas à l’origine de cette demande, ignorez ce message : votre mot de passe ne change pas.</p>
                <p style="margin:0;">Le bouton ne fonctionne pas ? Copiez cette adresse dans votre navigateur :<br>
                    <a href="{{ $link }}" style="color:#55606f;word-break:break-all;">{{ $link }}</a></p>
            </td></tr>
            <tr><td style="padding:16px 32px;border-top:1px solid #d5d5cf;font-size:12px;color:#7a828e;">
                Message automatique, merci de ne pas y répondre.
            </td></tr>
        </table>
    </td></tr>
</table>
</body>
</html>
