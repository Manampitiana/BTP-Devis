<?php

declare(strict_types=1);

namespace Tests\Feature;

use Tests\TestCase;

/** Seules les origines prévues peuvent appeler l'API depuis un navigateur. */
final class CorsTest extends TestCase
{
    /** @return array<string, string> */
    private function preflight(string $origin): array
    {
        $response = $this->call('OPTIONS', '/api/v1/auth/login', [], [], [], [
            'HTTP_ORIGIN' => $origin,
            'HTTP_ACCESS_CONTROL_REQUEST_METHOD' => 'POST',
            'HTTP_ACCESS_CONTROL_REQUEST_HEADERS' => 'authorization,content-type',
        ]);

        return ['allow' => (string) $response->headers->get('Access-Control-Allow-Origin', '')];
    }

    public function test_une_origine_inconnue_n_est_pas_autorisee(): void
    {
        $this->assertSame('', $this->preflight('https://pirate.exemple.com')['allow']);
        $this->assertSame('', $this->preflight('http://localhost.pirate.com')['allow']);
    }

    public function test_hors_production_localhost_est_autorise_sur_n_importe_quel_port(): void
    {
        $this->assertSame('http://localhost:5173', $this->preflight('http://localhost:5173')['allow']);
        $this->assertSame('http://127.0.0.1:5199', $this->preflight('http://127.0.0.1:5199')['allow']);
    }

    public function test_l_adresse_du_site_est_autorisee_quand_elle_est_configuree(): void
    {
        config(['cors.allowed_origins' => ['https://devis.exemple.mg']]);

        $this->assertSame('https://devis.exemple.mg', $this->preflight('https://devis.exemple.mg')['allow']);
        $this->assertSame('', $this->preflight('https://autre.exemple.mg')['allow']);
    }
}
