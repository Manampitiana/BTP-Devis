<?php

declare(strict_types=1);

namespace App\Services;

use Illuminate\Support\Facades\DB;
use Phar;
use PharData;
use RuntimeException;

/**
 * Sauvegarde, vérification et restauration (cahier des charges, 15 et CA-14).
 *
 * Une sauvegarde est un dossier daté (AAAAMMJJ-HHMMSS, en UTC) :
 *   database.sql.gz | database.sqlite.gz   la base, compressée ;
 *   files.tar.gz                           les fichiers privés (absent s'il n'y en a pas) ;
 *   manifest.json                          date, moteur, tailles et empreintes SHA-256.
 *
 * « Une sauvegarde non testée ne constitue pas une garantie de reprise » : verify() relit chaque fichier et compare son
 * empreinte, et la restauration est couverte par un test qui sauvegarde, détruit puis restaure une vraie base.
 *
 * Mots de passe : jamais sur la ligne de commande (visible dans la liste des processus) mais dans l'environnement
 * MYSQL_PWD du processus enfant.
 */
final class BackupService
{
    /** @param array{path: string, keep: int, files_path: string, mysqldump: string, mysql: string} $config */
    public function __construct(private readonly array $config)
    {
    }

    /**
     * Crée une sauvegarde complète et renvoie son manifeste.
     *
     * @return array<string, mixed>
     */
    public function create(string $label = ''): array
    {
        $root = $this->root();
        $name = gmdate('Ymd-His').($label !== '' ? '-'.preg_replace('/[^a-z0-9-]/i', '', $label) : '');
        $dir = $root.DIRECTORY_SEPARATOR.$name;
        if (! is_dir($dir) && ! mkdir($dir, 0700, true) && ! is_dir($dir)) {
            throw new RuntimeException("Impossible de créer le dossier de sauvegarde : {$dir}");
        }

        try {
            $driver = (string) DB::connection()->getDriverName();
            $dbFile = $driver === 'sqlite' ? 'database.sqlite.gz' : 'database.sql.gz';
            $this->dumpDatabase($driver, $dir.DIRECTORY_SEPARATOR.$dbFile);
            $files = $this->archiveFiles($dir.DIRECTORY_SEPARATOR.'files.tar.gz');

            $manifest = [
                'name' => $name,
                'createdAt' => gmdate('c'),
                'driver' => $driver,
                'database' => $this->describe($dir.DIRECTORY_SEPARATOR.$dbFile),
                'files' => $files ? $this->describe($dir.DIRECTORY_SEPARATOR.'files.tar.gz') : null,
                'php' => PHP_VERSION,
            ];
            file_put_contents($dir.DIRECTORY_SEPARATOR.'manifest.json', json_encode($manifest, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR));
        } catch (\Throwable $e) {
            // Une sauvegarde à moitié écrite est pire que pas de sauvegarde : on ne la laisse pas passer pour valide.
            $this->removeDirectory($dir);
            throw $e;
        }

        return $manifest;
    }

    /**
     * Les sauvegardes présentes, de la plus récente à la plus ancienne.
     *
     * @return list<string> noms de dossiers
     */
    public function all(): array
    {
        $root = $this->root();
        $names = array_values(array_filter(
            scandir($root) ?: [],
            static fn (string $n): bool => $n !== '.' && $n !== '..' && is_file($root.DIRECTORY_SEPARATOR.$n.DIRECTORY_SEPARATOR.'manifest.json'),
        ));
        rsort($names);

        return $names;
    }

    public function path(string $name): string
    {
        if ($name === '' || preg_match('/^[A-Za-z0-9-]+$/', $name) !== 1) {
            throw new RuntimeException('Nom de sauvegarde invalide.');
        }

        return $this->root().DIRECTORY_SEPARATOR.$name;
    }

    /**
     * Ce qui ne va pas dans une sauvegarde (liste vide : intacte). Relit chaque fichier et compare son empreinte.
     *
     * @return list<string>
     */
    public function verify(string $name): array
    {
        $dir = $this->path($name);
        $manifestFile = $dir.DIRECTORY_SEPARATOR.'manifest.json';
        if (! is_file($manifestFile)) {
            return ['manifest.json introuvable.'];
        }
        $manifest = json_decode((string) file_get_contents($manifestFile), true);
        if (! is_array($manifest) || ! isset($manifest['database']['file'])) {
            return ['manifest.json illisible.'];
        }

        $problems = [];
        foreach (['database', 'files'] as $part) {
            if (($manifest[$part] ?? null) === null) {
                continue;
            }
            $file = $dir.DIRECTORY_SEPARATOR.$manifest[$part]['file'];
            if (! is_file($file)) {
                $problems[] = "{$manifest[$part]['file']} est absent.";

                continue;
            }
            if (filesize($file) !== $manifest[$part]['bytes'] || hash_file('sha256', $file) !== $manifest[$part]['sha256']) {
                $problems[] = "{$manifest[$part]['file']} est altéré (taille ou empreinte différente).";

                continue;
            }
            if (! $this->isReadableGzip($file)) {
                $problems[] = "{$manifest[$part]['file']} n’est pas une archive gzip lisible.";
            }
        }

        return $problems;
    }

    /** Supprime les plus anciennes sauvegardes au-delà de $keep ; renvoie le nombre supprimé. */
    public function prune(?int $keep = null): int
    {
        $keep = max(1, $keep ?? $this->config['keep']);
        $removed = 0;
        foreach (array_slice($this->all(), $keep) as $name) {
            $this->removeDirectory($this->path($name));
            $removed++;
        }

        return $removed;
    }

    /**
     * Restaure la base (et les fichiers) depuis une sauvegarde vérifiée. DESTRUCTIF : remplace la base actuelle.
     * L'appelant doit avoir confirmé et fait une sauvegarde de sécurité avant.
     */
    public function restore(string $name): void
    {
        $problems = $this->verify($name);
        if ($problems !== []) {
            throw new RuntimeException('Sauvegarde non valide, restauration refusée : '.implode(' ', $problems));
        }

        $dir = $this->path($name);
        $manifest = json_decode((string) file_get_contents($dir.DIRECTORY_SEPARATOR.'manifest.json'), true, 512, JSON_THROW_ON_ERROR);
        $driver = (string) DB::connection()->getDriverName();
        if ($manifest['driver'] !== $driver && ! ($this->isMysqlFamily($manifest['driver']) && $this->isMysqlFamily($driver))) {
            throw new RuntimeException("Cette sauvegarde vient d’un moteur « {$manifest['driver']} », la base actuelle est « {$driver} » : restauration refusée.");
        }

        $this->restoreDatabase($driver, $dir.DIRECTORY_SEPARATOR.$manifest['database']['file']);
        if ($manifest['files'] !== null) {
            $this->restoreFiles($dir.DIRECTORY_SEPARATOR.$manifest['files']['file']);
        }
    }

    // ------------------------------------------------------------------ Base de données

    private function dumpDatabase(string $driver, string $target): void
    {
        if ($driver === 'sqlite') {
            $source = $this->sqlitePath();
            $snapshot = $target.'.tmp';
            @unlink($snapshot);
            // VACUUM INTO : copie cohérente même si une écriture a lieu pendant la sauvegarde.
            DB::connection()->statement('VACUUM INTO '.DB::connection()->getPdo()->quote($snapshot));
            $this->gzipFile($snapshot, $target);
            @unlink($snapshot);
            unset($source);

            return;
        }
        if (! $this->isMysqlFamily($driver)) {
            throw new RuntimeException("Moteur de base non géré par la sauvegarde : {$driver}.");
        }

        $args = self::mysqlArguments($this->connectionConfig(), $this->config['mysqldump'], true);
        $process = $this->start($args, $this->connectionConfig()['password'] ?? '');
        $out = gzopen($target, 'wb9');
        if ($out === false) {
            throw new RuntimeException('Impossible d’écrire la sauvegarde de la base.');
        }
        $bytes = 0;
        while (! feof($process['pipes'][1])) {
            $chunk = fread($process['pipes'][1], 1 << 20);
            if ($chunk === false || $chunk === '') {
                continue;
            }
            $bytes += strlen($chunk);
            gzwrite($out, $chunk);
        }
        gzclose($out);
        $error = (string) stream_get_contents($process['pipes'][2]);
        $code = $this->finish($process);
        if ($code !== 0 || $bytes === 0) {
            @unlink($target);
            throw new RuntimeException('mysqldump a échoué (code '.$code.') : '.trim($error));
        }
    }

    private function restoreDatabase(string $driver, string $source): void
    {
        if ($driver === 'sqlite') {
            $path = $this->sqlitePath();
            $tmp = $path.'.restore';
            $this->gunzipFile($source, $tmp);
            DB::disconnect();
            if (! rename($tmp, $path)) {
                @unlink($tmp);
                throw new RuntimeException('Impossible de remplacer le fichier de base SQLite.');
            }
            DB::purge();

            return;
        }

        $args = self::mysqlArguments($this->connectionConfig(), $this->config['mysql'], false);
        $process = $this->start($args, $this->connectionConfig()['password'] ?? '');
        $in = gzopen($source, 'rb');
        if ($in === false) {
            throw new RuntimeException('Impossible de lire la sauvegarde de la base.');
        }
        while (! gzeof($in)) {
            $chunk = gzread($in, 1 << 20);
            if ($chunk === false || $chunk === '') {
                continue;
            }
            fwrite($process['pipes'][0], $chunk);
        }
        gzclose($in);
        fclose($process['pipes'][0]);
        $error = (string) stream_get_contents($process['pipes'][2]);
        $code = $this->finish($process);
        if ($code !== 0) {
            throw new RuntimeException('mysql a échoué à la restauration (code '.$code.') : '.trim($error));
        }
    }

    /**
     * Arguments du programme mysqldump / mysql. Le mot de passe n'y figure JAMAIS (il passe par MYSQL_PWD).
     *
     * @param  array<string, mixed>  $connection
     * @return list<string>
     */
    public static function mysqlArguments(array $connection, string $binary, bool $dump): array
    {
        $args = [$binary, '--host='.($connection['host'] ?? '127.0.0.1'), '--port='.($connection['port'] ?? '3306'), '--user='.($connection['username'] ?? 'root'), '--default-character-set=utf8mb4'];
        if ($dump) {
            array_push($args, '--single-transaction', '--routines', '--triggers', '--no-tablespaces');
        }
        $args[] = (string) ($connection['database'] ?? '');

        return $args;
    }

    // ------------------------------------------------------------------ Fichiers privés

    private function archiveFiles(string $target): bool
    {
        $source = $this->config['files_path'];
        if (! is_dir($source) || count(array_diff(scandir($source) ?: [], ['.', '..', '.gitignore'])) === 0) {
            return false;
        }

        $tar = substr($target, 0, -3); // sans « .gz »
        @unlink($tar);
        $archive = new PharData($tar);
        $archive->buildFromDirectory($source);
        $archive->compress(Phar::GZ);
        unset($archive);
        @unlink($tar);

        return true;
    }

    private function restoreFiles(string $archive): void
    {
        $target = $this->config['files_path'];
        if (! is_dir($target) && ! mkdir($target, 0775, true) && ! is_dir($target)) {
            throw new RuntimeException("Impossible de créer le dossier des fichiers privés : {$target}");
        }
        $tmp = tempnam(sys_get_temp_dir(), 'btp').'.tar.gz';
        copy($archive, $tmp);
        try {
            (new PharData($tmp))->extractTo($target, null, true);
        } finally {
            @unlink($tmp);
        }
    }

    // ------------------------------------------------------------------ Utilitaires

    private function root(): string
    {
        $root = $this->config['path'];
        if (! is_dir($root) && ! mkdir($root, 0700, true) && ! is_dir($root)) {
            throw new RuntimeException("Impossible de créer le dossier des sauvegardes : {$root}");
        }

        return $root;
    }

    /** @return array<string, mixed> */
    private function connectionConfig(): array
    {
        return (array) DB::connection()->getConfig();
    }

    private function sqlitePath(): string
    {
        $path = (string) ($this->connectionConfig()['database'] ?? '');
        if ($path === '' || $path === ':memory:') {
            throw new RuntimeException('Base SQLite en mémoire : rien à sauvegarder.');
        }

        return $path;
    }

    private function isMysqlFamily(string $driver): bool
    {
        return $driver === 'mysql' || $driver === 'mariadb';
    }

    /** @return array{file: string, bytes: int, sha256: string} */
    private function describe(string $file): array
    {
        return ['file' => basename($file), 'bytes' => (int) filesize($file), 'sha256' => (string) hash_file('sha256', $file)];
    }

    private function gzipFile(string $source, string $target): void
    {
        $in = fopen($source, 'rb');
        $out = gzopen($target, 'wb9');
        if ($in === false || $out === false) {
            throw new RuntimeException('Impossible de compresser la sauvegarde.');
        }
        while (! feof($in)) {
            gzwrite($out, (string) fread($in, 1 << 20));
        }
        fclose($in);
        gzclose($out);
    }

    private function gunzipFile(string $source, string $target): void
    {
        $in = gzopen($source, 'rb');
        $out = fopen($target, 'wb');
        if ($in === false || $out === false) {
            throw new RuntimeException('Impossible de décompresser la sauvegarde.');
        }
        while (! gzeof($in)) {
            fwrite($out, (string) gzread($in, 1 << 20));
        }
        gzclose($in);
        fclose($out);
    }

    private function isReadableGzip(string $file): bool
    {
        $in = gzopen($file, 'rb');
        if ($in === false) {
            return false;
        }
        $ok = true;
        while (! gzeof($in)) {
            if (gzread($in, 1 << 20) === false) {
                $ok = false;
                break;
            }
        }
        gzclose($in);

        return $ok;
    }

    /**
     * @param  list<string>  $args
     * @return array{handle: resource, pipes: array<int, resource>}
     */
    private function start(array $args, string $password): array
    {
        $env = array_merge(getenv() ?: [], ['MYSQL_PWD' => $password]);
        $handle = proc_open($args, [0 => ['pipe', 'r'], 1 => ['pipe', 'w'], 2 => ['pipe', 'w']], $pipes, null, $env);
        if (! is_resource($handle)) {
            throw new RuntimeException('Impossible de lancer '.$args[0].' : vérifiez BTP_MYSQLDUMP / BTP_MYSQL dans .env.');
        }

        return ['handle' => $handle, 'pipes' => $pipes];
    }

    /** @param  array{handle: resource, pipes: array<int, resource>}  $process */
    private function finish(array $process): int
    {
        foreach ($process['pipes'] as $pipe) {
            if (is_resource($pipe)) {
                fclose($pipe);
            }
        }

        return proc_close($process['handle']);
    }

    private function removeDirectory(string $dir): void
    {
        if (! is_dir($dir)) {
            return;
        }
        foreach (array_diff(scandir($dir) ?: [], ['.', '..']) as $entry) {
            $path = $dir.DIRECTORY_SEPARATOR.$entry;
            is_dir($path) ? $this->removeDirectory($path) : @unlink($path);
        }
        @rmdir($dir);
    }
}
