# HarnessAcademico

**A desktop study app where the AI tutor critiques what you produce instead of producing it for you.**

[Español](README.es.md) · [Download](https://github.com/dpalazon-dev/harness-academico/releases/latest) · [First steps](docs/first-steps.md) · [First run](docs/first-run.md) · [Contributing](CONTRIBUTING.md) · [Discussions](https://github.com/dpalazon-dev/harness-academico/discussions)

![A notebook in HarnessAcademico: you select your own sentence, the tutor answers in the margin with a question, and its retrieval question enters the page only when you accept it](docs/assets/primeros-pasos/4-cuaderno.gif)

New here? [First steps](docs/first-steps.md) walks through the first use in five animated steps, from the installer to your first practice attempt ([full video](docs/assets/primeros-pasos/primeros-pasos.mp4), 86 s).

HarnessAcademico organises study around what you want to be able to *do*. Each subject becomes a plan of units; each unit names a capability and the observable criterion that shows you have it. You write first (what you already know, your notes from a source, your reconstruction without looking) and the tutor contrasts, questions and points out gaps. Practice attempts and spaced reviews come from that evidence, not from flashcards you did not write.

It is a modified version of [LearnHarness](https://github.com/amosblomqvist/learnharness) 0.6.0 by Amos Blomqvist, under the same AGPL-3.0-only licence. The interface is in **Spanish**. Credits and licences are in [NOTICE.md](NOTICE.md).

## What it does

- **Guided tutorial and app tour.** On first launch, a tutorial highlights the real interface and moves on only when you actually do each thing: connect a model, optionally prepare PDF reading and voice dictation, create a space and a plan, ask the tutor in a notebook and practise. Afterwards, a tour (*Conoce la app*, "Get to know the app") visits each section of the sidebar and explains it in a few sentences. Both can be repeated or skipped; see [First steps](docs/first-steps.md).
- **Spaces, plans and units.** One space per subject, with its plan, units, documents, notebooks and conversations. The tutor can propose plan changes or new units; nothing changes until you confirm.
- **A learning cycle, not a pipeline.** Initial dump before reading, capture from sources, reconstruction without the source, contrast and repair, then use and spaced retrieval. The app suggests the next step with a one-line reason and never blocks the others.
- **Practice that counts as evidence.** An attempt is declared confidence, an answer written without the source, a contrast and a self-assessment. The answer is frozen before you see the reference. Review intervals follow from those attempts.
- **Library.** Attach PDFs and read them page by page, with notes that keep their locator.
- **Notebooks.** Write in your own words; the tutor annotates in the margin, can draw a Mermaid diagram when you ask, and offers retrieval questions or facts that only enter your notebook when you accept them. A proactive mode decides whether it comments on its own. Comments can be read aloud with local Windows voices only, and you can dictate by voice: dictation runs on your machine with a local speech model, so no audio leaves it. The model (about 670 MB) is not in the installer: the app downloads it once, only when you ask.
- **Knowledge base.** Confirmed facts, each with its citation, are stored as plain files in a git repository in KBOL format. Optional: everything else works without it. The installer brings `uv` and a portable git; the app downloads the public [KBOL](https://github.com/dpalazon-dev/KBOL) (about 15 MB) by itself in the background, and the PDF reader (Docling, about 1.3 GB) only on demand, when you press a button. It sends no data about you. See [First run](docs/first-run.md).
- **Your models, your data.** Bring an API key, a supported subscription sign-in, the Claude Code CLI or an OpenAI-compatible endpoint (including a local server). The app is an agent: a subscription spends your plan's agent usage (Codex for ChatGPT, Claude Code for Claude), not the chat product's. Your data lives in folders you choose, as plain JSON and Markdown.

## Install (Windows x64)

1. Download `HarnessAcademico-<version>-x64-setup.exe` from [Releases](https://github.com/dpalazon-dev/harness-academico/releases/latest) and run it. The installer is **unsigned**, so Windows SmartScreen will warn about an unknown publisher: choose *More info → Run anyway*.
2. On first launch the app asks where to keep your data (default `Documents\HarnessAcademico`) and creates three folders there. Choosing *Salir* (Quit) creates nothing.
3. Configure a model in *Ajustes* (Settings) and create your first space. The guided tutorial walks you through it.

The first launch after installing can take 30 seconds or more while Windows Defender scans the new files; a *Preparando HarnessAcademico…* ("Preparing HarnessAcademico…") window shows meanwhile. Later launches take about 3 seconds.

Details, optional settings and how to remove the app: [docs/first-run.md](docs/first-run.md).

macOS and Linux targets are inherited from LearnHarness but have not been built or tested in this fork. Running from source may work there; reports are welcome.

## Privacy

- Your study data stays in the folders you chose. The app does not copy or sync them.
- Model requests send the context the task needs to the provider you configured. Local storage does not mean offline processing.
- API keys and sign-in tokens are stored in `%APPDATA%\HarnessAcademico`, outside your data folders.
- There is no telemetry. The only thing the app does on its own is check the public GitHub Releases page for a newer version (every 6 hours; it can be turned off in Settings) and download it; the new version installs when you close the app. Details in [First run](docs/first-run.md).

## Run from source

Requires Node 26, npm and Git. In PowerShell:

```powershell
npm ci
npm run dev                                          # terminal 1: dev server on http://localhost:3000
$env:LH_DEV_URL="http://localhost:3000"; npx electron .   # terminal 2: desktop window
npm test
npm run desktop:dist:win                             # Windows installer in dist/ (needs a clean git tree)
```

Without `LH_DATA_DIR`, development data goes to `data/` in the checkout.

See [development](docs/development.md) and [architecture](docs/architecture.md). Most of the study features live in [src/estudio](src/estudio). Domain vocabulary (in Spanish) is in [GLOSSARY.md](GLOSSARY.md); differences from LearnHarness are listed in [docs/sistema-comun/divergencias.md](docs/sistema-comun/divergencias.md).

## Support

- Bugs: [Issues](https://github.com/dpalazon-dev/harness-academico/issues).
- Questions and ideas: [Discussions](https://github.com/dpalazon-dev/harness-academico/discussions).
- Security problems: report privately as described in [SECURITY.md](SECURITY.md).

Issues and discussions are welcome in English or Spanish.

## Licence

[AGPL-3.0-only](LICENSE). Modified work notice and third-party credits: [NOTICE.md](NOTICE.md).
