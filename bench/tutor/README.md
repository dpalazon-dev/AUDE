# Offline tutor bench

Checks what the tutor actually does, with a real model, before a prompt is changed. It is run by hand and **never in CI**: CI runs `tests/*.test.ts` only, and nothing under `bench/` is a test. The only CI coverage here is `tests/bench-tutor*.test.ts`, which tests the runner's own logic with a scripted model and never calls one.

## What it runs

For each case and repetition:

1. Builds the tutor the way the app does: the native system prompt plus Estudio's additions (including the briefing), and the real tool schemas, over a temp Estudio seeded from the case. No tool runs for real; each is answered from the case (`tools`), or with "no data". A question tool ends the tutor's turn and the learner's answer is the next message. `probe_done` ends the conversation.
2. Plays the learner: scripted replies, or a model playing a persona.
3. Judges each criterion of the case with one model call: yes or no plus a quoted excerpt.
4. Reports per dimension, with the failures listed.

Method: dimensions per case, a rubric per sample, repetition of every case, a simulated learner when the case needs one, and abstention traps (a criterion marked `trap` is a case where the data holds nothing for the tutor to assert).

## Reading the report

- **Guarantee** dimensions (asserting a cause, asserting ignorance, completing for the learner, advancing the state) must show no violation in any repetition: `PASS` / `FAIL` / `INCOMPLETE` (a judge or run error left verdicts missing).
- **Adequacy** dimensions give the rate of satisfied verdicts. They are read, with no automatic threshold.
- **Observations** (the startup question stack) are counted, not judged.
- The judge is a model. Read the failures and the transcripts in `report.json` before trusting a verdict, and compare reports only if their prompt hashes tell you which prompts ran.

## Running it

From the repository root, with the app's data folder (it holds the model settings and keys; the bench only reads them):

```
npx tsx bench/tutor/run.ts --datos <app data folder> [--out <report folder>]
```

Options: `--reps 5` (repetitions per case), `--concurrency 3`, `--case <id>[,<id>]`, `--cases <file|folder>` (default `bench/tutor/cases`), `--tutor provider/id[:thinking]`, `--judge provider/id`, `--learner provider/id`. Without `--tutor` the tutor uses the strong model slot, and the judge and simulated learner the cheap one.

The report (`report.md`, `report.json` with the full transcripts, and `usage.jsonl`) goes to `<os temp>/aude-tutor-bench/<timestamp>` unless `--out` says otherwise. Keep it outside the repository. A full run of the precedence set takes a while: each repetition is several model calls on the CLI-backed provider.

## Cases

`cases/*.json` hold lists of cases (format and validation: `cases.ts`). Every case is synthetic and invented: no real learner, source or data. Real sources belong to the learner and live only in their own installation. No external benchmark data is included.

### Autonomy cases

`cases/autonomy.json` holds the correction, state, reading and production cases (two of each). Their tutor is a conversation like the precedence ones; the tools it calls are answered from the case. A Sustitución is observable as a call to `estudio_proponer_hecho` with its `sustituyeA` field, which the judge reads among the tool calls, so no tool is run for real. Run only this file with `--cases bench/tutor/cases/autonomy.json`.

### Generator cases

A case with `"agent": "generator"` does not run a conversation: it calls the app's task generator (`generateTask`: its prompt, its request and its parser) once per repetition on a unit of the setup, and the judge reads the request the generator received and the task it returned. The case carries `generation: { unit, kind, previousPrompts? }` (the unit by position in `setup.units`, the task kind to generate) and needs no `opening`, `learner` or `tools`. The model under test is the one `--tutor` names (the strong slot by default, as in the app); there is no simulated learner. A task the parser refuses counts as a failed repetition, as in the app. The report's prompt hash for `generator` is the hash of the generator's system prompt, so two reports show whether the generator's prompt changed between them. The alignment cases live in `cases/alignment.json`.

### Domain cases

`cases/domain-distributed-systems.json` and `cases/domain-grammar.json` repeat the precedence, quality, correction and autonomy families over the synthetic materials of the two acceptance Domains (`tests/fixtures/dominios/`; every passage the tutor is shown from those files is checked against the fixture by `tests/bench-tutor-domains.test.ts`). Each file also holds three cases designed by hand: the contrast of a free reconstruction made without the source against the source (what the source supports, what it contradicts and what it does not say), persistence with provenance (a claim proposed with its document, place and literal quote, and nothing without a source), and the factual correction of generated content (a generated reference that disagrees with the source). Run one Domain with `--cases bench/tutor/cases/domain-grammar.json` (or the other file); the guarantee dimensions must show no violation in any repetition.
