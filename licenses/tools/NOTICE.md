# uv y MinGit: componentes de terceros

HarnessAcademico incluye, en `resources/tools`, dos programas para que quien instale la app no tenga que instalar nada a mano. Se descargan al compilar el instalador con `scripts/tools-fetch.mjs`, fijados por SHA-256, y se distribuyen sin cambios.

## uv (`tools/uv/uv.exe`)

[uv](https://github.com/astral-sh/uv) 0.13.9, de Astral Software Inc. Doble licencia, a elegir: MIT (`uv-LICENSE-MIT.txt`) o Apache-2.0 (`uv-LICENSE-APACHE.txt`). La app lo usa para preparar KBOL y, si la persona lo pide, la lectura de PDF (Docling).

## MinGit (`tools/git/`)

[MinGit](https://github.com/git-for-windows/git/releases/tag/v2.56.1.windows.1) 2.56.1, la distribución mínima de [Git for Windows](https://gitforwindows.org/). Incluye Git (GNU General Public License, versión 2) y, junto a él, el intérprete `sh` y las utilidades POSIX de MSYS2 (`usr/bin`: `grep`, `head`, `tr`, `mktemp`…), con sus licencias propias (GPL, LGPL, MIT, BSD y otras). Los textos de licencia de cada paquete van dentro de la propia carpeta (`tools/git/LICENSE.txt` y `tools/git/*/share/licenses`).

La app usa este Git solo si el equipo no tiene otro en el PATH, y su `sh` para ejecutar el gancho `pre-commit` de la base de conocimiento.

**Código fuente.** El de Git for Windows está en <https://github.com/git-for-windows/git> (etiqueta `v2.56.1.windows.1`) y el de los paquetes MSYS2 que lo acompañan, en <https://github.com/msys2> (la lista de paquetes y versiones es `tools/git/etc/package-versions.txt`). Quien quiera el código de lo que lleva este instalador y no pueda obtenerlo allí puede pedirlo en las [incidencias](https://github.com/dpalazon-dev/harness-academico/issues) del repositorio.
