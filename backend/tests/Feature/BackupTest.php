<?php

declare(strict_types=1);

namespace Tests\Feature;

use App\Services\BackupService;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

/**
 * Critère CA-14 : « Une sauvegarde peut être restaurée lors d'un test documenté. » Ce test sauvegarde une VRAIE base
 * (fichier SQLite temporaire, pas la base de test), la détruit, la restaure et relit les données. Les commandes
 * (btp:backup, btp:backup-verify, btp:restore) sont celles utilisées en exploitation. Le cas MariaDB/MySQL (mysqldump et
 * mysql) ne peut pas être joué ici : voir docs/SAUVEGARDE.md pour la procédure à tester sur le serveur.
 */
final class BackupTest extends TestCase
{
    private string $work;

    protected function setUp(): void
    {
        parent::setUp();
        if (! extension_loaded('pdo_sqlite')) {
            $this->markTestSkipped('pdo_sqlite est requis par ce test.');
        }

        $this->work = sys_get_temp_dir().DIRECTORY_SEPARATOR.'btp-backup-'.bin2hex(random_bytes(4));
        mkdir($this->work.DIRECTORY_SEPARATOR.'private', 0777, true);
        file_put_contents($this->work.DIRECTORY_SEPARATOR.'private'.DIRECTORY_SEPARATOR.'plan.txt', 'plan du projet P-1');

        config([
            'database.connections.backup_test' => ['driver' => 'sqlite', 'database' => $this->work.DIRECTORY_SEPARATOR.'live.sqlite', 'prefix' => '', 'foreign_key_constraints' => true],
            'database.default' => 'backup_test',
            'btp.backup.path' => $this->work.DIRECTORY_SEPARATOR.'backups',
            'btp.backup.files_path' => $this->work.DIRECTORY_SEPARATOR.'private',
            'btp.backup.keep' => 3,
        ]);
        touch($this->work.DIRECTORY_SEPARATOR.'live.sqlite');
        DB::purge('backup_test');

        DB::statement('create table notes (id integer primary key, body text not null)');
        DB::table('notes')->insert([['body' => 'devis D-2026-003 accepté'], ['body' => 'facture F-2026-001 payée']]);
    }

    protected function tearDown(): void
    {
        DB::purge('backup_test');
        $this->rrmdir($this->work);
        parent::tearDown();
    }

    private function rrmdir(string $dir): void
    {
        if (! is_dir($dir)) {
            return;
        }
        foreach (array_diff(scandir($dir) ?: [], ['.', '..']) as $e) {
            is_dir($dir.DIRECTORY_SEPARATOR.$e) ? $this->rrmdir($dir.DIRECTORY_SEPARATOR.$e) : @unlink($dir.DIRECTORY_SEPARATOR.$e);
        }
        @rmdir($dir);
    }

    public function test_sauvegarde_puis_verification_puis_restauration_apres_destruction(): void
    {
        $this->assertSame(0, Artisan::call('btp:backup'));
        $backups = app(BackupService::class);
        $name = $backups->all()[0];
        $dir = $backups->path($name);

        $this->assertFileExists($dir.'/database.sqlite.gz');
        $this->assertFileExists($dir.'/files.tar.gz');
        $manifest = json_decode((string) file_get_contents($dir.'/manifest.json'), true);
        $this->assertSame('sqlite', $manifest['driver']);
        $this->assertSame(64, strlen($manifest['database']['sha256']));
        $this->assertSame([], $backups->verify($name));
        $this->assertSame(0, Artisan::call('btp:backup-verify'));

        // Destruction : la base perd ses données, un fichier privé disparaît et un autre est modifié.
        DB::table('notes')->delete();
        DB::table('notes')->insert(['body' => 'données incorrectes']);
        unlink($this->work.'/private/plan.txt');
        $this->assertSame(1, DB::table('notes')->count());

        $this->assertSame(0, Artisan::call('btp:restore', ['backup' => $name, '--force' => true]));

        $this->assertSame(['devis D-2026-003 accepté', 'facture F-2026-001 payée'], DB::table('notes')->orderBy('id')->pluck('body')->all());
        $this->assertSame('plan du projet P-1', file_get_contents($this->work.'/private/plan.txt'));
        // Une sauvegarde de sécurité de l'état détruit a été faite avant la restauration.
        $this->assertCount(2, $backups->all());
        $this->assertStringContainsString('avant-restauration', implode(' ', $backups->all()));
    }

    public function test_une_sauvegarde_alteree_est_detectee_et_refusee(): void
    {
        Artisan::call('btp:backup');
        $backups = app(BackupService::class);
        $name = $backups->all()[0];
        $file = $backups->path($name).'/database.sqlite.gz';

        $bytes = (string) file_get_contents($file);
        file_put_contents($file, substr_replace($bytes, 'X', 20, 1));
        $this->assertNotSame([], $backups->verify($name));
        $this->assertSame(1, Artisan::call('btp:backup-verify', ['backup' => $name]));

        DB::table('notes')->delete();
        $this->assertSame(1, Artisan::call('btp:restore', ['backup' => $name, '--force' => true]));
        // Rien n'a été remplacé : la base actuelle est intacte (vide ici).
        $this->assertSame(0, DB::table('notes')->count());
    }

    public function test_un_fichier_manquant_est_signale(): void
    {
        Artisan::call('btp:backup');
        $backups = app(BackupService::class);
        $name = $backups->all()[0];
        unlink($backups->path($name).'/files.tar.gz');

        $problems = $backups->verify($name);
        $this->assertSame(['files.tar.gz est absent.'], $problems);
    }

    public function test_seules_les_n_plus_recentes_sauvegardes_sont_gardees(): void
    {
        $backups = app(BackupService::class);
        foreach (['a', 'b', 'c', 'd', 'e'] as $label) {
            $backups->create($label);
            sleep(1); // noms datés à la seconde
        }
        $this->assertCount(5, $backups->all());

        $this->assertSame(2, $backups->prune());
        $kept = $backups->all();
        $this->assertCount(3, $kept);
        $this->assertStringEndsWith('e', $kept[0]);
        $this->assertStringEndsWith('c', $kept[2]);
        $this->assertSame(0, $backups->prune());
    }

    public function test_sans_fichier_prive_la_sauvegarde_ne_cree_pas_d_archive_vide(): void
    {
        unlink($this->work.'/private/plan.txt');
        Artisan::call('btp:backup');
        $backups = app(BackupService::class);
        $name = $backups->all()[0];

        $this->assertFileDoesNotExist($backups->path($name).'/files.tar.gz');
        $this->assertNull(json_decode((string) file_get_contents($backups->path($name).'/manifest.json'), true)['files']);
        $this->assertSame([], $backups->verify($name));
    }

    public function test_la_restauration_exige_force_en_production_et_une_confirmation_sinon(): void
    {
        Artisan::call('btp:backup');
        $name = app(BackupService::class)->all()[0];
        DB::table('notes')->delete();

        // Sans --force et sans réponse positive : annulée.
        $this->artisan('btp:restore', ['backup' => $name])->expectsConfirmation("Remplacer TOUTES les données actuelles par la sauvegarde {$name} ?", 'no')->assertExitCode(1);
        $this->assertSame(0, DB::table('notes')->count());

        // En production : --force obligatoire.
        $this->app['env'] = 'production';
        $this->artisan('btp:restore', ['backup' => $name])->assertExitCode(1);
        $this->assertSame(0, DB::table('notes')->count());
    }

    public function test_un_nom_de_sauvegarde_ne_peut_pas_sortir_du_dossier(): void
    {
        $this->expectException(\RuntimeException::class);
        app(BackupService::class)->path('../../etc');
    }

    public function test_une_base_en_memoire_ne_se_sauvegarde_pas(): void
    {
        config(['database.connections.backup_test.database' => ':memory:']);
        DB::purge('backup_test');

        $this->assertSame(1, Artisan::call('btp:backup'));
        $this->assertSame([], app(BackupService::class)->all());
    }

    public function test_le_mot_de_passe_ne_figure_jamais_dans_la_ligne_de_commande(): void
    {
        $args = BackupService::mysqlArguments(['host' => 'db.exemple.mg', 'port' => 3307, 'username' => 'btp', 'password' => 'secret-123', 'database' => 'btp_devis'], 'mysqldump', true);

        $this->assertSame('mysqldump', $args[0]);
        $this->assertContains('--host=db.exemple.mg', $args);
        $this->assertContains('--port=3307', $args);
        $this->assertContains('--user=btp', $args);
        $this->assertContains('--single-transaction', $args);
        $this->assertSame('btp_devis', end($args));
        $this->assertStringNotContainsString('secret-123', implode(' ', $args));

        $restore = BackupService::mysqlArguments(['database' => 'btp_devis'], 'mysql', false);
        $this->assertNotContains('--single-transaction', $restore);
    }
}
