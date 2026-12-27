<?php

declare(strict_types=1);

namespace Tests\Unit;

use App\Enums\Role;
use App\Support\Permissions;
use PHPUnit\Framework\TestCase;

/**
 * Vérifie que la matrice du serveur reste alignée sur le cahier des charges (section 3)
 * et sur src/lib/permissions.ts. Ces tests n'ont pas besoin de base de données.
 */
final class PermissionsTest extends TestCase
{
    public function test_admin_a_tous_les_droits_sur_toutes_les_ressources(): void
    {
        foreach (Permissions::RESOURCES as $resource) {
            foreach (Permissions::ACTIONS as $action) {
                $this->assertTrue(Permissions::can(Role::Admin, $action, $resource), "$action $resource");
            }
        }
    }

    public function test_le_comptable_gere_factures_et_paiements_mais_pas_les_devis(): void
    {
        $this->assertTrue(Permissions::can(Role::Comptable, 'creer', 'invoices'));
        $this->assertTrue(Permissions::can(Role::Comptable, 'valider', 'payments'));
        $this->assertFalse(Permissions::can(Role::Comptable, 'creer', 'estimates'));
        $this->assertFalse(Permissions::can(Role::Comptable, 'modifier', 'estimates'));
    }

    public function test_le_responsable_ne_cree_pas_de_facture(): void
    {
        $this->assertTrue(Permissions::can(Role::Responsable, 'consulter', 'invoices'));
        $this->assertFalse(Permissions::can(Role::Responsable, 'creer', 'invoices'));
        $this->assertFalse(Permissions::can(Role::Responsable, 'consulter', 'users'));
    }

    public function test_le_metreur_ne_voit_ni_factures_ni_paiements(): void
    {
        $this->assertFalse(Permissions::can(Role::Metreur, 'consulter', 'invoices'));
        $this->assertFalse(Permissions::can(Role::Metreur, 'consulter', 'payments'));
        $this->assertTrue(Permissions::can(Role::Metreur, 'creer', 'metre'));
    }

    public function test_le_magasinier_ne_touche_que_le_catalogue(): void
    {
        $this->assertTrue(Permissions::can(Role::Magasinier, 'modifier', 'catalog'));
        $this->assertFalse(Permissions::can(Role::Magasinier, 'creer', 'catalog'));
        $this->assertFalse(Permissions::can(Role::Magasinier, 'consulter', 'clients'));
    }

    public function test_le_client_ne_peut_que_consulter_ses_documents(): void
    {
        $this->assertTrue(Permissions::can(Role::Client, 'consulter', 'invoices'));
        $this->assertTrue(Permissions::can(Role::Client, 'exporter', 'estimates'));
        $this->assertFalse(Permissions::can(Role::Client, 'consulter', 'clients'));
        $this->assertFalse(Permissions::can(Role::Client, 'creer', 'invoices'));
        $this->assertFalse(Permissions::can(Role::Client, 'consulter', 'expenses'));
    }

    public function test_seul_admin_administre_les_utilisateurs_et_le_journal(): void
    {
        foreach (Role::cases() as $role) {
            $expected = $role === Role::Admin;
            $this->assertSame($expected, Permissions::can($role, 'administrer', 'users'), $role->value);
            $this->assertSame($expected, Permissions::can($role, 'consulter', 'audit'), $role->value);
        }
    }

    public function test_une_ressource_ou_action_inconnue_est_refusee(): void
    {
        $this->assertFalse(Permissions::can(Role::Responsable, 'inconnue', 'clients'));
        $this->assertFalse(Permissions::can(Role::Responsable, 'consulter', 'inconnu'));
    }
}
