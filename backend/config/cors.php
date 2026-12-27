<?php

declare(strict_types=1);

/*
 * Origines autorisées à appeler l'API depuis un navigateur. L'application s'authentifie par jeton (en-tête
 * Authorization), pas par cookie : « * » ne donnerait pas accès aux sessions, mais n'a aucune raison de rester ouvert.
 *
 * En PRODUCTION, renseigner FRONTEND_URL avec l'adresse exacte du site (plusieurs adresses : séparées par des virgules),
 * par exemple FRONTEND_URL=https://devis.exemple.mg. Sans cela, le navigateur refuse les appels de l'interface.
 * Hors production, n'importe quel port de localhost / 127.0.0.1 est accepté (Vite change de port s'il est occupé).
 */
$origins = array_values(array_filter(array_map('trim', explode(',', (string) env('FRONTEND_URL', '')))));

return [
    'paths' => ['api/*'],
    'allowed_methods' => ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    'allowed_origins' => $origins,
    'allowed_origins_patterns' => env('APP_ENV') === 'production' ? [] : ['#^http://(localhost|127\.0\.0\.1):\d+$#'],
    'allowed_headers' => ['Authorization', 'Content-Type', 'Accept', 'X-Requested-With'],
    'exposed_headers' => [],
    'max_age' => 600,
    'supports_credentials' => false,
];
