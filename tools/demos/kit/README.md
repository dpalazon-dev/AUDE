# Vendored kit (stageshow)

Origin: the `kit/` folder of the **stageshow** skill, MIT licence, copyright (c) 2026 Benji Taylor.
The licence text is in [`LICENSE`](LICENSE), unmodified.

Only the files the demo scenes need are vendored (the import closure of `Stage`, `Collapse`,
`Act` and the virtual clock). Everything else in the original kit (phone and iOS frames,
messages, charts, code blocks, controls, parts, other motion components) and all of
`kit/brands/` (third-party logos and artwork under their own licences) are **not** included.

Local modifications:

- `index.ts` is rewritten as a trimmed entry point exporting only `Stage`, `Collapse` and the
  `Act` type. The original re-exports the whole kit, including `brands`.
- All other files are byte-for-byte copies of the upstream kit.
