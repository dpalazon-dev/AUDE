<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/aude-intro-oscuro.svg">
    <img alt="Aude" src="docs/assets/aude-intro-claro.svg" width="420">
  </picture>
</p>

<p align="center">
  <a href="LICENSE"><img alt="License: AGPL-3.0-only" src="https://img.shields.io/github/license/dpalazon-dev/AUDE"></a>
  <img alt="Platform: Windows x64" src="https://img.shields.io/badge/platform-Windows%20x64-blue">
  <a href="https://github.com/dpalazon-dev/AUDE/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/dpalazon-dev/AUDE/actions/workflows/ci.yml/badge.svg"></a>
</p>

<p align="center">
  <a href="https://github.com/dpalazon-dev/AUDE/releases">Download</a> |
  <a href="docs/first-steps.md">First steps</a> |
  <a href="docs/README.md">Documentation</a> |
  <a href="CONTRIBUTING.md">Contributing</a> |
  <a href="README.es.md">Español</a>
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/aude-overview-dark.svg">
    <img alt="Aude overview: a study workspace whose tutor questions and critiques your work. Agents, knowledge with citations, your folders (read only with permission) and the tutor run on your computer; only model requests leave, to the provider you choose or a local server." src="docs/assets/aude-overview-light.svg" width="100%">
  </picture>
</p>

<p align="center">
  <strong>AI that sharpens your judgment instead of replacing it.</strong><br>
  Aude is a desktop study app with an AI tutor that asks, contrasts and points out gaps while you write, recall and explain. Nothing it proposes enters your notes until you accept it.
</p>

- **You do the thinking.** Notes, answers and explanations are yours; the tutor works from the margin.
- **Evidence, not flashcards.** You answer without the source, your answer is frozen, then contrasted; reviews follow from your own attempts.
- **Your models, your data.** Bring your own key, subscription or local model; your study lives in plain files, in folders you choose.

## Why Aude

The name comes from the Latin *sapere aude*: dare to know, dare to think for yourself. Aude is built on that idea. You write, recall, explain and decide. The tutor does not write your notes for you: it questions them.

Study is organised around what you want to be able to *do*. Each subject becomes a plan of units, and each unit names a capability and the observable criterion that shows you have it. Practice attempts and spaced reviews come from your own evidence, not from flashcards you did not write.

![A notebook in Aude: you select your own sentence, the tutor answers in the margin with a question, and its retrieval question enters the page only when you accept it](docs/assets/primeros-pasos/4-cuaderno.gif)

## Features

**Study method**

- **Spaces, plans and units.** One space per subject, with its plan, units, documents, notebooks and conversations. The tutor can propose plan changes or new units; nothing changes until you confirm.
- **A learning cycle, not a pipeline.** Initial dump before reading, capture from sources, reconstruction without the source, contrast and repair, then use and spaced retrieval. The app suggests the next step with a one-line reason and never blocks the others.
- **Practice that counts as evidence.** An attempt is a declared confidence, an answer written without the source, a contrast and a self-assessment. The answer is frozen before you see the reference. Review intervals follow from those attempts.

**Working material**

- **Notebooks.** You write in your own words. The tutor annotates in the margin, can draw a Mermaid diagram when you ask, and offers retrieval questions or facts that only enter your notebook when you accept them. A proactive mode decides whether it comments on its own.
- **Library.** Attach PDFs and read them page by page, with notes that keep their locator.
- **Knowledge base (optional).** Confirmed facts, each with its citation, are stored as plain files in a git repository in KBOL format. Everything else works without it.
- **Voice.** Dictation runs on your machine with a local speech model, so no audio leaves it. Comments can be read aloud with local Windows voices only.

**Your models, your data**

- Bring an API key, a supported subscription sign-in, the Claude Code CLI or an OpenAI-compatible endpoint, including a local server. See [custom and local models](docs/custom-providers.md).
- The app is an agent: a subscription spends your plan's agent usage (Codex for ChatGPT, Claude Code for Claude), not the chat product's.
- Your data lives in folders you choose, as plain JSON and Markdown.

**Getting started**

- A guided tutorial highlights the real interface and moves on only when you do each thing. Afterwards, a tour (*Conoce la app*, "Get to know the app") explains each section of the sidebar. Both can be repeated or skipped.

The interface is in Spanish.

## Install

Aude ships as a Windows x64 installer.

1. Download the `-x64-setup.exe` installer from [Releases](https://github.com/dpalazon-dev/AUDE/releases) and run it. The installer is **unsigned**, so Windows SmartScreen will warn about an unknown publisher: choose *More info*, then *Run anyway*.
2. On first launch the app asks where to keep your data (by default, a folder in Documents) and creates three folders there. Choosing *Salir* (Quit) creates nothing.
3. Configure a model in *Ajustes* (Settings) and create your first space.

The first launch after installing can take 30 seconds or more while Windows Defender scans the new files. A preparation window shows meanwhile. Later launches take about 3 seconds.

The installer brings `uv` and a portable git. The app downloads the public [KBOL](https://github.com/dpalazon-dev/KBOL) (about 15 MB) in the background, the PDF reader (Docling, about 1.3 GB) only when you press a button, and the dictation model (about 670 MB) only when you ask. It sends no data about you.

Details, optional settings and how to remove the app: [First run](docs/first-run.md).

macOS and Linux targets are inherited from LearnHarness but have not been built or tested in this fork. Running from source may work there; reports are welcome.

### First steps

[First steps](docs/first-steps.md) walks through the first use in five animated steps, from the installer to your first practice attempt ([full video](docs/assets/primeros-pasos/primeros-pasos.mp4), 86 s). Day-to-day usage is in [Getting started](docs/getting-started.md). Shortcuts and appearance are in [Keyboard shortcuts](docs/keyboard.md) and [Themes](docs/themes.md).

## Build from source

You need Node 24, npm and Git. In PowerShell:

```powershell
git clone https://github.com/dpalazon-dev/AUDE.git
cd aude
npm ci

npm run dev                                               # terminal 1: dev server on http://localhost:3000
$env:LH_DEV_URL="http://localhost:3000"; npx electron .   # terminal 2: desktop window
```

Checks:

```powershell
npm run typecheck   # tsc --noEmit
npm run lint        # ESLint, including import restrictions
npm test            # test suite, see the note below
npm run build       # Next.js production build
```

Run the tests with `npm test`, not by calling `tsx` directly. The script `scripts/run-tests.mjs` caps memory and concurrency and preloads a guard that stops a failing assertion between DOM nodes from freezing the machine.

To build the Windows installer, run `npm run desktop:dist:win`. It writes to `dist/` and needs a clean git tree. On Windows, `scripts/windows/compilar.ps1 -SoloCompilar` does it from the checked-out commit, and `scripts/windows/arrancar.ps1` opens the development window with data folders outside the checkout. See [Desktop builds and releases](docs/desktop-release.md).

Without `LH_DATA_DIR`, development data goes to `data/` in the checkout. More in [Development](docs/development.md).

## Architecture in brief

Aude is a Next.js application inside an Electron desktop shell. The server owns the agent runs and writes everything to the filesystem; the browser layer projects those records into notebooks, practice and the knowledge graph.

```mermaid
flowchart LR
    UI["Interface (app, components)"] --> SERVER["Server (src/server)"]
    SERVER --> AGENT["Agent and tools (src/agent)"]
    AGENT --> MODEL["Your model provider"]
    SERVER --> STORE["Filesystem store (src/store)"]
    STORE --> DATA[("Your data folders")]
    SHELL["Electron shell (electron/)"] --> UI
```

Most of the study features live in [src/estudio](src/estudio). Read [Architecture](docs/architecture.md) for runtime flows, storage and integration boundaries, and [The theory of learning and teaching](docs/teaching-methodology.md) for the method behind it. Domain vocabulary (in Spanish) is in [GLOSSARY.md](GLOSSARY.md). Differences from LearnHarness are listed in [docs/sistema-comun/divergencias.md](docs/sistema-comun/divergencias.md).

## Privacy and data

- Your study data stays in the folders you chose. The app does not copy or sync them.
- Model requests send the context the task needs to the provider you configured. Local storage does not mean offline processing.
- API keys and sign-in tokens are stored in the app's folder under `%APPDATA%`, outside your data folders.
- There is no telemetry. The only thing the app does on its own is check the public GitHub Releases page for a newer version (every 6 hours; it can be turned off in Settings) and download it. The new version installs when you close the app.

## Contributing

Bug reports, focused fixes, documentation, translations and testing are welcome, in English or Spanish. Read [CONTRIBUTING.md](CONTRIBUTING.md) first. Discuss changes to the study method, the tutor's behaviour or the data format before implementing them.

- Bugs and agreed work: [Issues](https://github.com/dpalazon-dev/AUDE/issues), with templates for bug reports and feature requests.
- Questions and ideas: [Discussions](https://github.com/dpalazon-dev/AUDE/discussions).
- Participation is governed by the [Code of Conduct](CODE_OF_CONDUCT.md).

### Security

Report security problems privately, as described in [SECURITY.md](SECURITY.md). Do not open a public issue for them.

## License and acknowledgements

Aude is licensed under the [AGPL-3.0-only](LICENSE). It is a modified version of [LearnHarness](https://github.com/amosblomqvist/learnharness) 0.6.0 by Amos Blomqvist, under the same licence. The modified work notice and all third-party credits are in [NOTICE.md](NOTICE.md).

Ideas and code from other projects are credited there: [StudyHarness](https://github.com/Ihjas-tk/study-harness) (MIT), [DeepTutor](https://github.com/HKUDS/DeepTutor) (Apache-2.0), [riddled.ai](https://riddled.ai) and [Pi](https://github.com/earendil-works/pi) (MIT). The installer bundles [uv](https://github.com/astral-sh/uv), MinGit and a local dictation engine ([whisper.cpp](https://github.com/ggml-org/whisper.cpp)), each under its own licence.

Fonts: Inter and JetBrains Mono in the interface, and Libre Baskerville in brand pieces, all under the SIL Open Font License.
