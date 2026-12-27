// Lance TOUTES les vérifications d'un coup : contrôle de types, puis chaque verification/checkN.ts, et affiche un tableau.
//   npx tsx verification/run-all.ts            (tout)
//   npx tsx verification/run-all.ts plan       (seulement les contrôles du plan : 17 et suivants)
import { existsSync, readdirSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const dir = dirname(fileURLToPath(import.meta.url))
const root = join(dir, '..')
const only = process.argv[2]
const tsxCli = join(root, 'node_modules', 'tsx', 'dist', 'cli.mjs')
const useNpx = !existsSync(tsxCli) || process.env.RUN_ALL_NPX === '1'
if (useNpx) console.log('tsx n’est pas installé dans le projet : utilisation de « npx tsx » (plus lent). Pour aller plus vite : npm install -D tsx\n')
const checks = readdirSync(dir)
  .map((f) => /^check(\d+)\.ts$/.exec(f))
  .filter((m): m is RegExpExecArray => m !== null)
  .map((m) => Number(m[1]))
  .filter((n) => (only === 'plan' ? n >= 17 : true))
  .sort((a, b) => a - b)

interface Row { name: string; ok: boolean; detail: string; ms: number }
const rows: Row[] = []

const t0 = Date.now()
const tsc = spawnSync(process.execPath, [join(root, 'node_modules/typescript/bin/tsc'), '--noEmit'], { cwd: root, encoding: 'utf8' })
rows.push({ name: 'types (tsc)', ok: tsc.status === 0, detail: tsc.status === 0 ? 'aucune erreur' : (tsc.stdout || tsc.stderr).split('\n').slice(0, 3).join(' | '), ms: Date.now() - t0 })

for (const n of checks) {
  const t = Date.now()
  const file = join(dir, `check${n}.ts`)
  // tsx installé dans le projet : lancé directement. Sinon (ou si RUN_ALL_NPX=1) : « npx tsx » (shell requis sous Windows).
  const r = useNpx
    ? spawnSync('npx', ['tsx', file], { cwd: root, encoding: 'utf8', timeout: 180_000, shell: true })
    : spawnSync(process.execPath, [tsxCli, file], { cwd: root, encoding: 'utf8', timeout: 180_000 })
  const out = `${r.stdout ?? ''}\n${r.stderr ?? ''}${r.error ? `\n${r.error.message}` : ''}`
  const ok = r.status === 0
  const passed = (out.match(/^OK /gm) ?? []).length
  const failed = out.split('\n').filter((l) => l.startsWith('FAIL')).slice(0, 2).join(' | ')
  // En cas d'erreur d'exécution, on montre le vrai message (pas la ligne « Node.js vXX » qui termine toute erreur).
  const crash = out.split('\n').map((l) => l.trim()).filter((l) => l !== '' && !/^Node\.js v/.test(l) && !/^\^+$/.test(l) && !/^at /.test(l)).slice(0, 2).join(' | ')
  rows.push({ name: `check${n}`, ok, detail: ok ? `${passed} contrôle(s) OK` : failed || crash || 'échec sans message', ms: Date.now() - t })
}

const width = Math.max(...rows.map((r) => r.name.length))
for (const r of rows) console.log(`${r.ok ? 'OK  ' : 'ÉCHEC'}  ${r.name.padEnd(width)}  ${String(r.ms).padStart(5)} ms  ${r.detail}`)
const bad = rows.filter((r) => !r.ok)
console.log(bad.length === 0 ? `\nTOUT EST OK (${rows.length} contrôles)` : `\n${bad.length} ÉCHEC(S) sur ${rows.length} : ${bad.map((b) => b.name).join(', ')}`)
process.exit(bad.length === 0 ? 0 : 1)