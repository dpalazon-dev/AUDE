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
- **Development tools:** `.agents/matt-pocock-LICENSE` (MIT); they are not part of the distributed application.
