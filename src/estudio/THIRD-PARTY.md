# Attributions and licences

Estudio is distributed under AGPL-3.0-only, the same licence as LearnHarness (see `LICENSE`). This file lists the third-party material it contains and what was consulted without copying.

## StudyHarness (adapted logic)

- Repository: https://github.com/Ihjas-tk/study-harness
- Commit reviewed: `fd6eb70a035ac6014ae00862c3bea5e589fabda5`
- Licence: MIT, Copyright (c) 2026 Ihjas-tk

Three files of an assessment module (`src/assessment/`, later `src/estudio/assessment/`) adapted logic from StudyHarness, translated from Python to TypeScript:

| Removed file | Origin in StudyHarness | What it adapted |
| --- | --- | --- |
| `calibration.ts` | `learn/src/learn/ladder.py` | Brier score |
| `policy.ts` | `learn/src/learn/ladder.py` | Policy vocabulary and review ladder |
| `queue.ts` | `learn/src/learn/queue.py` | Order of the due-items queue |

That module had no production importer and was removed in full; the adapted code is no longer in the tree. The versions published before the removal did distribute it, with the copyright notice and the MIT licence in the header of each file; for that reason the attribution and the licence text are kept here. The rest of the module (store, backups, locking, schema, service, projections, transitions, calendar and types) was the fork's own code; only the calendar is still in use, in `src/estudio/calendar.ts`.

Licence text:

```text
MIT License

Copyright (c) 2026 Ihjas-tk

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## DeepTutor (reference, no code)

- Repository: https://github.com/HKUDS/DeepTutor
- Commit consulted: `60fb3bdfddb30b7740c7ce3bd9b28d908f2af6db` (version 1.7.2)
- Licence: Apache-2.0

DeepTutor served as a reference for assessment rules and for the organisation of the interface. No code, text or graphic assets of theirs have been copied or adapted, so its licence imposes no obligations on this module. Checked on 14 November 2026 by comparing the fork's lines against their source code.

## js-yaml 4.3.2

https://github.com/nodeca/js-yaml

MIT licence. Runtime dependency installed from npm; its licence travels in the package itself.
