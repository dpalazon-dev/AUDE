// Prueba de humo de las herramientas empaquetadas: uv y MinGit existen y arrancan, y el
// `sh` de MinGit ejecuta un script (lo que necesita el gancho pre-commit, que es bash/sh).
// Uso: node scripts/smoke-tools.mjs <carpeta de recursos>   (p. ej. dist/win-unpacked/resources)
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";

const recursos = process.argv[2] && resolve(process.argv[2]);
if (!recursos) throw new Error("Uso: node scripts/smoke-tools.mjs <carpeta resources>");
const tools = join(recursos, "tools");
const uv = join(tools, "uv", "uv.exe");
const git = join(tools, "git", "cmd", "git.exe");
const sh = join(tools, "git", "usr", "bin", "sh.exe");
const gancho = join(recursos, "conocimiento", "pre-commit");
for (const file of [uv, git, sh, gancho]) if (!existsSync(file)) throw new Error(`Falta en el paquete: ${file}`);

const salida = (file, args) => execFileSync(file, args, { encoding: "utf8", timeout: 60_000, windowsHide: true }).trim();
console.log(`[smoke-tools] ${salida(uv, ["--version"])}`);
console.log(`[smoke-tools] ${salida(git, ["--version"])}`);
if (salida(sh, ["-c", "printf ok"]) !== "ok") throw new Error("El sh de MinGit no ejecuta scripts");
// El gancho es sintaxis sh válida con el intérprete empaquetado.
execFileSync(sh, ["-n", gancho], { timeout: 60_000, windowsHide: true });
console.log("[smoke-tools] el sh de MinGit ejecuta scripts y acepta el gancho pre-commit");
