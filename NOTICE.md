# Modified work notice

HarnessAcademico is a modified version of [LearnHarness](https://github.com/amosblomqvist/learnharness), by Amos Blomqvist.

- **Original work:** LearnHarness 0.6.0, tag `v0.6.0`, commit `a63664767ebdd7e5af08f7f501b720e02b2ddc32`.
- **Licence:** GNU Affero General Public License, version 3 only (AGPL-3.0-only). The text is in `LICENSE` and has not been altered from the original.
- **Modifications:** by David Palazón, since 11 November 2026. This repository starts from a single snapshot of that work, without its development history; the differences from the original are described in `docs/sistema-comun/divergencias.md` and `docs/adr/`.
- **Name:** this version is called HarnessAcademico. "LearnHarness" designates the original work and is not used to identify this one.

The whole modified work is governed by the AGPL-3.0-only. Anyone who receives a copy, or uses it over a network, has the right to obtain its corresponding source code under the terms of that licence.

## Credits and inspiration

HarnessAcademico brings together ideas from several projects in a single application. This section acknowledges them, whether or not any of their code is in the repository; licence obligations, where there are any, are in the next section.

- **[LearnHarness](https://github.com/amosblomqvist/learnharness)**, by Amos Blomqvist (AGPL-3.0-only). It is the foundation: the conversational tutor, practice, the knowledge graph, the plugin platform and the desktop app come from it.
- **[StudyHarness](https://github.com/Ihjas-tk/study-harness)**, by Ihjas-tk (MIT). It inspires the assessment cycle: an answer frozen before seeing the reference, self-assessment, confidence calibration and spaced review. Three files also adapt its code; see `src/estudio/THIRD-PARTY.md`.
- **[DeepTutor](https://github.com/HKUDS/DeepTutor)**, by HKUDS (Apache-2.0). It inspires the organisation of the experience (knowledge hub, reading with the source alongside, guided learning, notebooks and per-subject spaces) and several assessment rules, such as that declaring is not demonstrating and that help reduces independence. It contains none of its code.
- **[riddled.ai](https://riddled.ai)**. It inspires the shape of the notebooks: ink annotations in the margin next to a sentence, a mode that decides whether the tutor steps in on its own, a purpose written by the learner and several readers with different perspectives on the same text. The interaction idea is taken, not its brand, its texts or its graphic design. It contains none of its code.
- **[Pi](https://github.com/earendil-works/pi)**, by Mario Zechner (MIT). The agent engine the conversation runs on, inherited from LearnHarness.

## Third-party material

- **Inside the original:** the notices that LearnHarness already included are kept in place (`src/estudio/THIRD-PARTY.md`, `docs/compaction-accounting.md`, `public/fonts/OFL.txt` and the headers of `src/agent/image-processing/`).
- **Added by this version:** `src/estudio/THIRD-PARTY.md` (StudyHarness, MIT; DeepTutor as a reference without code).
- **Tools bundled in the installer (`licenses/tools`):** the installer ships two programs in `resources/tools` so that nobody has to install them by hand. They are downloaded when the installer is built with `scripts/tools-fetch.mjs`, pinned by SHA-256, and distributed unchanged. Details in `licenses/tools/NOTICE.md`.
  - **[uv](https://github.com/astral-sh/uv) 0.13.9**, by Astral Software Inc. Dual-licensed, at your option: MIT (`licenses/tools/uv-LICENSE-MIT.txt`) or Apache-2.0 (`licenses/tools/uv-LICENSE-APACHE.txt`). The app uses it to prepare KBOL and, on request, PDF reading (Docling).
  - **[MinGit](https://github.com/git-for-windows/git/releases/tag/v2.56.1.windows.1) 2.56.1**, the minimal distribution of [Git for Windows](https://gitforwindows.org/). It includes Git (GNU General Public License, version 2) and, alongside it, the `sh` interpreter and the MSYS2 POSIX utilities (`usr/bin`: `grep`, `head`, `tr`, `mktemp`, and others), under their own licences (GPL, LGPL, MIT, BSD and others). The licence texts of each package are inside the folder itself (`tools/git/LICENSE.txt` and `tools/git/*/share/licenses`). The app uses this Git only when the machine has no other one in the `PATH`, and its `sh` to run the knowledge base `pre-commit` hook. **Source code:** that of Git for Windows is at <https://github.com/git-for-windows/git> (tag `v2.56.1.windows.1`) and that of the accompanying MSYS2 packages at <https://github.com/msys2> (the list of packages and versions is `tools/git/etc/package-versions.txt`). Anyone who wants the source of what this installer carries and cannot obtain it there can request it in the repository's [issues](https://github.com/dpalazon-dev/harness-academico/issues).
- **Local dictation engine (`licenses/stt`):** the installer ships, in `resources/stt`, a speech recognition engine that works offline. Details in `licenses/stt/NOTICE.md`.
  - **[whisper.cpp](https://github.com/ggml-org/whisper.cpp) `b5907`** (`bin/`): the `parakeet-cli` program and the `parakeet` and `ggml` libraries. Copyright (c) 2023-2026 The ggml authors. MIT licence: see `licenses/stt/whisper.cpp-LICENSE.txt`. Built with this repository's workflow `.github/workflows/stt-binaries.yml`, with the Vulkan backend.
  - **Microsoft Visual C++ runtime** (`bin/`): `msvcp140*.dll`, `vcruntime140*.dll`, `vcomp140.dll`, `concrt140.dll` and `vccorlib140.dll` are Microsoft Visual C++ redistributable files, shipped alongside the program (app-local deployment) under the Visual Studio licence terms for redistributable code.
  - **Parakeet TDT 0.6B v3** (`models/ggml-parakeet-tdt-0.6b-v3-q8_0.bin`): the original model is [nvidia/parakeet-tdt-0.6b-v3](https://huggingface.co/nvidia/parakeet-tdt-0.6b-v3), by NVIDIA, under the [Creative Commons Attribution 4.0 International (CC BY 4.0)](https://creativecommons.org/licenses/by/4.0/) licence. Modification: converted to the GGUF format and quantised to 8 bits (`q8_0`) by ggml-org, published at [ggml-org/parakeet-GGUF](https://huggingface.co/ggml-org/parakeet-GGUF) under the MIT licence. HarnessAcademico distributes the converted file without further changes.
- **Development tools:** `.agents/matt-pocock-LICENSE` (MIT); they are not part of the distributed application.
