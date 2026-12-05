# First run on Windows

This guide covers installing Aude, choosing where your data lives, the optional settings and how to remove the app. For models, dictation and files, see [Getting started](getting-started.md).

## 1. Install

Download `Aude-<version>-x64-setup.exe` from [Releases](https://github.com/dpalazon-dev/AUDE/releases) and run it. It installs for your user only, in `%LOCALAPPDATA%\Programs\harnessacademico`, without asking for administrator rights.

The installer is not signed. SmartScreen shows "Windows protected your PC": choose **More info → Run anyway**. You can check the download against the SHA-256 listed in the release notes:

```powershell
Get-FileHash .\Aude-*-x64-setup.exe -Algorithm SHA256
```

## 2. Choose your data folder

On the first launch the app asks where to keep your data. The default is `Documents\Aude`.

- **Usar esta carpeta** creates `datos`, `conocimiento` and `almacen` inside it and writes the paths to `%APPDATA%\Aude\rutas.json`.
- **Elegir otra…** lets you pick another base folder first.
- **Salir** closes the app and creates nothing.

| Folder | Contents |
|---|---|
| `datos` | Conversations, spaces, units, practice, notebooks and settings. |
| `conocimiento` | The knowledge base: a git repository in KBOL format. Each confirmed batch is a local commit; nothing is pushed anywhere. |
| `almacen` | Imported PDFs and their processed text. |

The first launch after installing can take 30 seconds or more while Windows Defender scans the new files. A *Preparando Aude…* window appears after 4 seconds; the app waits up to 120 seconds. Closing that window cancels the launch. Later launches take about 3 seconds.

## 3. Configure a model

Open **Ajustes** from the sidebar and connect at least one model: a provider API key, a supported subscription sign-in, the [Claude Code CLI](claude-code.md) or a [custom OpenAI-compatible endpoint](custom-providers.md). Then assign the Strong, Cheap and Vision slots. The interface opens without a model, but the tutor needs one.

## 4. Start studying

Create a space for a subject, state what you want to be able to do, and let the tutor propose a plan of units. Inside a unit, start with the initial dump: write what you already know before reading anything.

## Optional: `rutas.json`

`%APPDATA%\Aude\rutas.json` holds the paths. You can edit it with the app closed.

```json
{
  "datos": "C:\\Users\\you\\Documents\\Aude\\datos",
  "conocimiento": "C:\\Users\\you\\Documents\\Aude\\conocimiento",
  "almacen": "C:\\Users\\you\\Documents\\Aude\\almacen",
  "uv": "C:\\Users\\you\\.local\\bin\\uv.exe",
  "kbol": "C:\\Users\\you\\KBOL",
  "nombre": "Lucía"
}
```

| Key | Required | Meaning | Server variable |
|---|---|---|---|
| `datos` | yes | Usage data folder (must exist) | `LH_DATA_DIR` |
| `conocimiento` | yes | Knowledge base folder (must exist) | `ESTUDIO_KB_DIR` |
| `almacen` | yes | Imported PDFs folder (must exist) | `KBOL_ALMACEN` |
| `uv` | no | Path to `uv.exe`. If given, it must exist and it wins over the one the installer brings. Default: the `uv` that ships with the app (a development checkout uses the one in `PATH`) | `ESTUDIO_UV` |
| `kbol` | no | Checkout of the public [KBOL](https://github.com/dpalazon-dev/KBOL) (0.13 or later) used for PDF import and knowledge base validation. If given, it must be an existing folder. Default: the copy the app manages itself, `%LOCALAPPDATA%\Aude\kbol\0.13.0` (see below). At every launch the log records its folder, commit and versions | `ESTUDIO_KBOL_DIR` |
| `nombre` | no | How the tutor and the knowledge base call you (one line, 60 characters at most). Default: your Windows user name with a capital first letter | `ESTUDIO_NOMBRE` |

- Paths must be absolute; in JSON, backslashes are doubled.
- An environment variable with the server variable's name wins over the file.
- If the file is invalid or a path does not exist, the app shows which key and path are wrong and does not start.

## Tools the app brings, and what it downloads

You do not install anything by hand. The installer ships two small tools inside the app folder:

- **uv** (about 32 MB), which runs KBOL's Python tools. `rutas.json` or `ESTUDIO_UV` wins; otherwise the app uses its own copy.
- **MinGit** (a portable git, about 90 MB unpacked), used for the knowledge base repository only when your machine has no `git` in `PATH`. If you already have git, the app uses yours.

Both are pinned by SHA-256 in `scripts/tools-fetch.mjs` and their licences are in `licenses/tools` (MinGit is GPL-2.0, and the notice there says where its source is).

**What the app downloads by itself, in the background.** On the first launch, without asking, the app downloads the pinned KBOL release (v0.13.0, about 15 MB) from GitHub, checks its SHA-256, unpacks it into `%LOCALAPPDATA%\Aude\kbol\0.13.0` and runs `uv sync --locked --no-dev` there, which fetches KBOL's own Python packages (and a Python, if the machine has none). It never blocks the app: if you are offline or a step fails, the reason goes to `main.log` and the next launch tries again. KBOL powers the knowledge base validation. Nothing about you or your study is sent: these are plain downloads of public files.

**What it downloads only when you ask.** Reading PDFs uses Docling: about 370 MB to download and 1.3 GB installed, and its models (served by Hugging Face) are downloaded as well the first time a PDF is converted. The app never installs it on its own. Press **Preparar la lectura de PDF (≈1,3 GB)**, in *Ajustes → General* or where *Incorporar PDF* says it is missing: it shows progress, can be cancelled and can be repeated safely; if it fails it says so and offers to retry. Without it everything else works.

**Voice dictation works the same way.** The installer carries the speech engine (about 18 MB) but not the speech model: the Parakeet model is about 670 MB, which is why the installer is about 230 MB and not 0.9 GB. Press **Preparar el dictado (≈670 MB)**, in *Ajustes → General* or in the dialog that opens when you press the microphone (or Ctrl+D) without it. It downloads the model once from Hugging Face, from a pinned revision and checked against its SHA-256, into `%LOCALAPPDATA%\Aude\dictado\parakeet-tdt-0.6b-v3-q8_0` (outside your data), with progress, cancellation, retry and resume. Your audio is never sent anywhere: only the model is downloaded. Without it everything else works.

**If you use your own KBOL** (a checkout, for development or to test another version), set the `kbol` key of `rutas.json` or `ESTUDIO_KBOL_DIR`: the app then manages nothing and uses that folder as it is. A KBOL older than 0.13 (the Spanish one) does not work: the `kbol:` line of `main.log` says so. Each launch writes the KBOL folder, commit and versions there.

On a machine with no knowledge base yet, the app turns `conocimiento` into a git repository and installs the `pre-commit` hook itself (copied from the installed package, using the uv and KBOL it resolved). The hook runs KBOL on every commit touching `kb/`. It checks the whole staged tree, so a broken record blocks every later commit until it is fixed (or you skip the hook once with the `--no-verify` option of `git commit`); see `docs/sistema-comun/divergencias.md`. An existing hook that is not the app's own is left alone.

A knowledge base written with the Spanish KBOL (records with `clase`, `estado`, `F-…` ids) is migrated once with `node scripts/conocimiento/migrar-a-kbol-publico.mjs` (see the header of the script for its options): it rewrites the records and the store metadata, regenerates the structures with `di structure` and validates the result with KBOL. It commits nothing, and the app refreshes its own hook in `conocimiento/.git/hooks` when it next sets the repository up. Try it on copies first.

## Updates

Aude looks for a newer version when it starts and every 6 hours while it is open. It does this by asking the project's public GitHub Releases page which version is the latest published one; if yours is older, it downloads the new installer in the background and installs it when you close the app. A message offers *Reiniciar ahora* if you would rather update straight away. Your data and settings stay as they are.

The check sends nothing about you or your study: no identifier, no usage data, and the app has no telemetry. Only published releases count; drafts are invisible to the app.

To turn the automatic check off, go to *Ajustes → General → Actualizaciones automáticas*. *Buscar actualizaciones* (also in the app menu, reachable with Alt) always checks on demand.

The installer is unsigned, so Windows SmartScreen may warn again on an update, as it did on the first install, when the new file has changed enough to look unfamiliar. If the update installs silently on close you will not see it; if it asks, choose *More info → Run anyway*.

## Only one copy at a time

The app writes `datos\harnessacademico.lock` while it is open and refuses to start a second copy on the same data. If the app was closed abruptly, the next launch replaces the stale lock. If you back up or sync the `datos` folder, leave that file out.

## Updating from a version installed under the previous name

The app used to be called HarnessAcademico. The Aude installer upgrades that install in place (same install folder, same uninstall entry) and renames the Start menu and desktop shortcuts. On the first launch afterwards, the app moves its settings folder from the old name to `%APPDATA%\Aude` (renaming it; if it cannot, because the old version is still open or a file is locked, it copies it and leaves the old one untouched), and the downloaded dictation model folder to `%LOCALAPPDATA%\Aude\dictado` (if that cannot be moved, the app keeps reading it from the old place). The study data folders you chose are not moved or renamed: `rutas.json` still points to them. The managed KBOL copy is not moved either (its Python environment cannot be relocated): the app keeps using it where it is until a new one exists. Nothing is deleted; once everything works you can remove the old folders by hand.

## Where things are

| Path | Contents |
|---|---|
| `%LOCALAPPDATA%\Programs\harnessacademico` | The installed app. |
| `%LOCALAPPDATA%\Aude\kbol` | The KBOL copy the app manages, with its `estado.json` (on a machine upgraded from the previous name, it may still be under `%LOCALAPPDATA%\HarnessAcademico\kbol`). Safe to delete: it is downloaded again. |
| `%APPDATA%\Aude` | `rutas.json`, window state, logs (`logs\main.log`) and account credentials (`auth.json`). Not your study data. |
| Your data folder | `datos`, `conocimiento`, `almacen`. |

## Uninstall

Remove **Aude** from *Settings → Apps → Installed apps*. The uninstaller removes the program only. Your data folder and `%APPDATA%\Aude` (including saved credentials) stay; delete them by hand if you no longer want them.

## Something went wrong

Attach the end of `%APPDATA%\Aude\logs\main.log` to an [issue](https://github.com/dpalazon-dev/AUDE/issues/new/choose), after removing anything private. Never attach `auth.json`, API keys or your study data.
