# Plugin examples and source reading map

Use the [authoring guide](plugin-authoring.md) for workflow and lifecycle rules and the
[API reference](plugin-api/README.md) for public signatures. This page maps those APIs
to working source, not a second API specification. Read each project's README before
building or exercising it: plugins are trusted local code, not sandboxed extensions.

## Choose a starting point

| Start here | Role | What to learn |
| --- | --- | --- |
| [Hello plugin](../examples/plugins/hello-plugin/README.md) | Minimal starter; no build | Frontend activation, a view, explicit action placements, a host button/dialog and per-mount cleanup |
| [Drawing Pad](../plugins/drawing-pad/README.md) | Core source reference | Session-context actions, shortcuts, surfaces, learner-submission image attachment and acknowledgment-aware draft consumption |

Hello is the smallest place to begin. The official source project, Drawing Pad, is the
primary substantial example; read the route below for the extension point you need rather
than copying a whole feature. The [focused recipes](#focused-recipes-for-gaps) fill
remaining gaps instead of replacing it.

## Core references are not Community packages

The ID **`drawing-pad`** is reserved for an app-shipped Core plugin, even when its Core
package is disabled, broken or missing. Their sources are included for study and
adaptation, not installation as Community duplicates. Enable the app-supplied features
in **Settings → Core plugins**. App updates supply Core code; writable records live
under `<learning data>/core-plugin-data/<id>/`, separate from that code.

A Community fork needs its **own manifest ID and matching folder name**. Also review
contribution/type identifiers, native tool names and code-fence names: changing a
plugin ID alone does not resolve every collision. Follow the relevant public contract's ownership/admission rules.
Always use `ctx.directory` for code and `ctx.dataDirectory` for writable records;
do not infer one from the other.

Hello and the focused
recipes contain ready-to-load `dist/` files. Nothing in this reference is installed,
enabled or run automatically.

## Source layout and prerequisites

The downloaded authoring kit preserves the repository layout:

```text
<kit-root>/
  types/                          # shared, type-only SDK
  docs/                           # guide, API reference and this map
  examples/plugins/
    hello-plugin/
    managed-agent/
    teaching-extension/
  plugins/
    drawing-pad/
```

Each `plugins/<id>/` project is exported **byte-for-byte from its canonical source
files**, including `src/`, `scripts/`, `tests/`, licenses/notices, manifests,
`package.json`, lockfile and TypeScript configuration where present. Generated or
local `node_modules/`, `.sdk/`, `dist/` and `data/` are excluded. The shared SDK stays
at kit-root `types/`; it is not duplicated into each project. Keep this layout intact
so README/source links work both in the repository and the extracted kit. Do not
install the whole kit as a plugin.

### TypeScript projects

For Drawing Pad, copy the extracted
kit's `types/` **contents** into that project's `.sdk/` **before npm dependency setup**.
From the project's `plugins/<id>/` directory in the extracted kit:

```sh
mkdir -p .sdk
cp -R ../../types/. .sdk/
```

These projects use the local `learnharness-plugin-api` package through `file:.sdk`.
The declarations are type-only, never a runtime host import. Set up the project's
development dependencies and the SDK's declared peers/types separately;
the source export does not supply a toolchain or installed dependencies. Consult
`types/package.json` for the matching peers rather than choosing arbitrary Pi versions.
A copied SDK by itself is not sufficient for typechecking without those prerequisites.

`npm run sdk` is **checkout-only**: it invokes
`../../scripts/build-plugin-types.mjs` from a LearnHarness source checkout with its
dependencies. That host generator is not supplied in the downloaded kit; use the
copy step above there.

### Build separately from installation and tests

Once dependencies are available, the official source project has the build-only
command, run in its own directory:

```sh
npm run build
```

Its script writes directly to that project's `dist/`, bundles runtime dependencies
and copies required assets/notices. Build cleanup refuses symlinked `dist/` and
misplaced `dist/data/` and preserves sibling `data/`. It does not start/build the host,
install/enable a plugin, call a model or update Core code. For a newly identified
Community fork, follow the [Community installation guide](plugin-authoring.md#package-and-installation);
do not install the reserved-ID reference.

## Reading routes

### Drawing Pad: contextual actions and learner input preparation

Read the [README](../plugins/drawing-pad/README.md),
[view context](plugin-view-context.md) and [session-extension contract](plugin-session-extension-contract.md).

1. [`src/main.ts`](../plugins/drawing-pad/src/main.ts): contextual actions and scoped
   shortcuts, captured native surface target, settings and submission interception.
2. [`src/reference.ts`](../plugins/drawing-pad/src/reference.ts) and
   [`src/poses.ts`](../plugins/drawing-pad/src/poses.ts): respect host-selected input,
   reveal/availability and accepted-pose occurrences rather than reconstructing them.
3. [`src/state.ts`](../plugins/drawing-pad/src/state.ts) and
   [`src/submission.ts`](../plugins/drawing-pad/src/submission.ts): captured revisions,
   acknowledgment-aware consumption and additive native image attachment.
4. [`src/sheet.ts`](../plugins/drawing-pad/src/sheet.ts),
   [`src/strokes.ts`](../plugins/drawing-pad/src/strokes.ts) and
   [`src/geometry.ts`](../plugins/drawing-pad/src/geometry.ts): plugin-owned drawing,
   gestures, camera and bounded export geometry. Then
   [`src/capture.ts`](../plugins/drawing-pad/src/capture.ts) and
   [`src/fonts.ts`](../plugins/drawing-pad/src/fonts.ts) for cancellation-aware capture.
5. [`src/backend.ts`](../plugins/drawing-pad/src/backend.ts),
   [`src/settings.ts`](../plugins/drawing-pad/src/settings.ts),
   [`tests/`](../plugins/drawing-pad/tests/) and
   [`scripts/build.mjs`](../plugins/drawing-pad/scripts/build.mjs): preferences,
   public learning reads, validation, fixtures and notices.

Drawing state is per-window memory, not a durable editable answer store. The host
still owns submission acceptance, image processing and model image-capability rules.

## Focused recipes for gaps

These small no-build examples are secondary recipes for mechanisms not demonstrated
as directly by the primary sources:

- [Managed Agent](../examples/plugins/managed-agent/README.md): persistent interactive
  conversations through `ctx.agents`, pending input tools, request IDs, subscription
  and navigation-independent backend work. Read
  [`dist/backend.cjs`](../examples/plugins/managed-agent/dist/backend.cjs) with
  [`dist/main.js`](../examples/plugins/managed-agent/dist/main.js) for the controlled
  composer and frontend/backend bridge. This is not a feature-scale gallery.
- [Teaching Extension](../examples/plugins/teaching-extension/README.md): additive
  native tools through `registerTools`, a tool renderer, simple fence and
  `createBackgroundTool` dispatch/result delivery. Read
  [`dist/backend.cjs`](../examples/plugins/teaching-extension/dist/backend.cjs) and
  [`dist/main.js`](../examples/plugins/teaching-extension/dist/main.js). It is a focused
  existing-agent recipe, not a replacement for custom learner-input contracts.

Explicitly running their agents/workers may incur configured-provider costs. Reading,
copying or enabling examples is not permission to make model requests. For APIs not
covered by a route, use the API reference and the guide instead of inventing example
behavior.

## What the checks do—and do not—supply

| Project | Plugin-only checks after prerequisite setup | Extra environment / boundary |
| --- | --- | --- |
| Drawing Pad | `npm run typecheck`, `npm test`, `npm run build` | `test:browser` imports private checkout host components/assets and dependencies; the exported kit alone cannot run it. No `test:native` script. |

The source export preserves tests for study; it does **not** promise all tests are
standalone. Read the project's README and harness for environment variables and
platform assumptions. Host-only integration tests and private host modules are not exported with these
projects. Native packaged-host checks require an independently supplied matching host,
not just the public declaration SDK or a built plugin.

Use disposable profiles, synthetic records and loopback fixtures. Plugin checks are
not real-provider, hardware, full Electron-window, installer, cross-platform or human
functional acceptance. No dependency installation, host launch, provider request or
verification run is implied by this map.
