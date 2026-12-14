# Architecture

Aude is a Next.js application with an Electron desktop host. The server owns agent runs, conversation records, background work, and filesystem persistence; the browser projects those records into a lesson/practice UI and knowledge graph.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/aude-architecture-dark.svg">
  <img alt="How a turn works in Aude: you write; the message is saved first; a fresh tutor is built from saved history; it calls your chosen model provider; tools and workers run (web research only leaves your computer with your permission once private files were read); the answer is saved and streamed back. Conversations, the knowledge base and PDFs stay in local folders you choose; file access is denied by default and widened by a native gesture. Outside a turn only the update check and on-request model downloads leave; there is no telemetry." src="assets/aude-architecture-light.svg" width="100%">
</picture>

This reference describes the [repository source](README.md#about-these-docs). See [Development](development.md) for commands and [the teaching theory](teaching-methodology.md) for pedagogical intent.

## Code boundaries

| Area | Responsibility / starting points |
| --- | --- |
| `app/` | Pages and HTTP transport; `api/chat/route.ts`, `api/chats/` |
| `components/` | Browser state and presentation; `session-core.ts`, `chat.tsx`, `graph-view.tsx`, `a2ui/` (the surface renderer and the components of the A2UI catalogs) |
| `src/server/` | Composition, admission, liveness, HTTP-facing services; `chat-handler.ts`, `jobs.ts`, `stores.ts` |
| `src/agent/` | Agent construction, tools, provider streams, workers; `teacher-agent.ts`, `models.ts`, `tools.ts`, `subagents/` |
| `src/core/` | Contracts, record/view projections, domain algorithms; `input-events.ts`, `native-messages.ts`, `view.ts`, `graph.ts`, `a2ui/` (surface templates, owners and the protocol types) |
| `src/store/` | Filesystem adapters for chats, jobs, graph, settings, and credentials |
| `electron/` | Desktop launch, navigation/permission guards, credential transport, browser helper, updater |

[`eslint.config.mjs`](../eslint.config.mjs) restricts shell imports into `src/` to the core/server barrels, prevents core imports from IO layers, and prevents agents importing server/store adapters. Dependencies arrive through injected contexts/ports. These rules are not a proof of pure core, one composition root, or one writer per store: some core modules are Node-bound and excluded from the browser barrel; server modules can import adapters. Scripts, Electron, and tests are outside these zones.

## Conversations and turns

A **conversation** is a durable `ChatRecord` with native `LhMessage[]`, settings, optional plan, and usage logs. Missing `kind` means teaching (chat → probe → plan → teach); `practice` selects the practitioner. An **engine** is the resolved Pi model, stream function, and thinking level. An application **turn** constructs a fresh native Pi `Agent` from saved history; it can make several model calls and execute tools. It is not an HTTP connection or a single generation.

```mermaid
flowchart LR
    INPUT[Browser input] --> POST[POST /api/chat]
    POST --> SAVE[Validate and save input]
    SAVE --> RUN[Server-owned Agent run]
    RECORD[ChatRecord] --> RUN
    RUN --> ENGINE[PiEngine]
    RUN --> TOOLS[Tools and background dispatch]
    RUN --> SETTLE[Save output and usage]
    SETTLE --> RECORD
    RUN --> STREAM[Replay and live event stream]
    STREAM --> VIEW[SessionModel → projectView → UI]
```

[`chat-handler.ts`](../src/server/chat-handler.ts) resolves readiness, waits for compaction, re-reads durable truth, and claims per-chat liveness. A competing turn gets **409**. Accepted input is saved before inference; subscription automatic inputs can instead remain staged until dispatch admission. The HTTP response acknowledges admission, while `GET /api/chats/:id/stream` carries replay/live events and a terminal state.

The stored record has two projections:

- [`toLlmMessages`](../src/core/native-messages.ts) strips app metadata, flattens model-facing markers, applies the active compaction cut, and repairs eligible interrupted tool pairs at the provider boundary.
- [`projectView`](../src/core/view.ts) derives UI messages, tool parts and markers; the transcript then paints them as [A2UI surfaces](#agent-ui-a2ui-surfaces), traces or cards. It is not the stored format or provider wire.

Pi seeds the system prompt/tools at construction; that synthetic system message is not persisted. New turns therefore get current instructions. The app does not use the AI SDK's client-transcript replacement or `addToolOutput` loop.

Settlement persists new native messages, plan snapshots, and usage, including partial output on abort. Failed input writes refuse inference; failed reply writes are surfaced before the terminal and do not masquerade as successful empty turns. Cleanup releases liveness. A memory-only failure notice can inform reattaching views without fabricating saved transcript content.

### Streaming and recovery

[`pi/ui-stream.ts`](../src/server/pi/ui-stream.ts) emits native agent events. Partial-message updates replace a slot; they are not accumulated text deltas. Replay retains settled events and the latest in-flight updates, with coalesced live fan-out. Tool IDs are uniquified against history so persistence, answer routing, and provider context agree.

Disconnecting a browser detaches a view, not the agent. Explicit abort is separate. [`session-core.ts`](../components/session-core.ts) owns reattachment, bounded 409 recovery, and adoption of canonical state. One recovery attachment is allowed after premature EOF/read failure; repeated transport failure shows an error.

What the learner has typed into a pending surface (answer text, reasoning, "Otra…") survives navigating away in memory, per call. Provider-response retry is explicit: it preserves failed attempts on disk while omitting the eligible failed tail from temporary model context. It is not mount-time replay or automatic retry of arbitrary failures.

### Side questions

Each explanation and its associated question share one durable side conversation in teaching and practice sessions. A quiet speech-bubble entry in message history or **Ask** on selected text opens that conversation in a movable floating window, with an optional side dock ([`side-thread.tsx`](../components/side-thread.tsx), [`use-side-thread.ts`](../components/use-side-thread.ts)). Closing only hides it; saved exchanges remain reopenable. The companion never silently changes conversations as the session advances; **Go to current step →** optionally opens that step's separate history, preserving docking and per-thread drafts. Older conversations remain usable and receive the latest visible lesson on each request. Pin/Unpin switches between floating and docked presentation. Both use the theme background: opaque when docked, 50% opaque with 18px backdrop blur when floating. The input uses the main composer's opaque card surface. All four edges and all four corners resize the floating panel; opposite edges stay anchored, with the default 416px width as the preferred minimum and smaller viewports taking precedence. Chosen dimensions survive conversation switches while floating; the dock keeps its existing width. The floating panel clears only the macOS traffic-light corner, sharing the native gutter dimensions and zoom truth; ordinary browser placement is unchanged. Learner messages are right-aligned bubbles capped at 70% width; helper replies remain unboxed. The inline microphone uses the existing recorder with an explicit side-draft destination: the shortcut follows side-composer focus, a recording keeps its starting destination, and closing finishes it into that saved draft. Three compact bars sample the recorder's existing RMS signal locally while recording; they do not animate in silence or rerender the main chat. Enter on side controls stays inside the companion, including while docked. Main dictation retains its separate input claim and main submission never waits for side recording. Selected passages retain their original native message and exact-text selector as canonical citation metadata, independently of the thread's segment head. **Cite** is separate: it inserts an atomic quotation chip into the last-focused main composer or thinking field, and expands that quotation when the input is sent to the model.

A side answer is **not an application turn**. [`server/side-chat.ts`](../src/server/side-chat.ts) owns one tool-less streamed call per conversation on the session's selected model, with model/key readiness checks but no main-turn liveness, so a check, active problem, or running main turn does not block it. The helper receives a text reconstruction of the learner-visible lesson as a quoted document, not internal tool traffic or a compaction summary ([`core/side-chat.ts`](../src/core/side-chat.ts)). Open checks and active problems omit answer keys, explanations and committed solutions; question options use the learner's deterministic shuffled order. The helper receives its own thread once, separately from the lesson. Its fixed side-only brevity fragment follows the shared voice/accuracy/formatting appendix, favoring the smallest useful answer—normally one or two short sentences—rather than a mini-lesson. Closing detaches the view; Stop keeps the partial reply. Accepted usage is recorded in `turns` under the side answer's id. Changes announce on `side-chats-changed`; routes live under `app/api/chats/[id]/side-chats/`.

`ChatRecord.sideChats` holds live UI history. At main-turn start and before each subsequent internal model call, the server gathers new raw exchanges from **all** conversations, including older steps, and appends attributed custom `side-question` entries without changing earlier native history. Internal updates use the SDK's next-turn preparation hook, with normal message lifecycle events after tool results. The first call and admission-recovery calls get fresh cargo through the SDK's initial steering poll. Neither path interrupts an active call or schedules an extra teacher response. They persist with that running turn, using its existing settlement/failure contract. The pre-turn compaction trigger includes prospective side exchanges, but summarizes only already-saved history—not those new exchanges. The final SDK request hook checks the actual context after prepared references and queued steering have joined, on initial and internal calls, against the selected model's input budget (with the output reserve bounded by its maximum output; an unknown window uses the configured budget). Oversized new exchanges stay pending, with no delivery watermark: an actionable local failed response preserves the main input and completed tools for Retry or a larger model. No internal compaction, automatic extra teacher call, silent dropping, or summarization of the new exchanges occurs. A local refusal restores unadmitted automatic input without authorization recovery; its error remains visible. Its settle-time compaction kick is skipped so Retry remains available, and that Retry may cross only compaction performed by its own preflight gate—not earlier compaction or intervening input. Silent idle/parked dismissals record only the dismissal; they cannot pre-publish unchecked side exchanges into compaction history. Live replies contribute only their currently available text; a later request appends the remaining suffix and terminal status, never the already-recorded prefix. Non-prefix corrections are explicitly attributed as updated wording rather than silently replacing earlier text. The main input remains write-ahead; raw side exchanges are already durable in `sideChats`. Tentative reference entries pass final request validation and, for subscriptions, the existing dispatch admission gate. Only admitted entries publish with the running turn's settlement; refusal withdraws only unadmitted transient references, not learner steers, completed tools, earlier admitted entries, or raw history. Those immutable entries hold the delivery watermarks, which survive restart and compaction; unadmitted requests and failed saves cannot consume new exchanges. An interrupted ephemeral run is reported once if its published partial has no surviving reply. Sibling questions defer delivery until all native results are adjacent. Main requests never wait for a helper, and helper settlement never writes main-context entries on its own. Native model projection renders updates as user-role reference, not tutor replies; the shared fragment explains provenance and continuations. Updates are available to teacher/practice context and compaction, but not treated as new learner submissions by extraction or continuation logic. Chat-record version 2 separates this contract from older applications; legacy development snapshot entries remain unchanged and seed the new delivery ledger.

## Teaching and practice

[`teacher-agent.ts`](../src/agent/teacher-agent.ts) and the [tool registry](../src/agent/tools.ts) compose different agents over the same teaching history:

| Agent | Interaction | Other tools |
| --- | --- | --- |
| Chat | `ask_user_question` (framing only), `start_probe` | Read-only files, research/PDF dispatch; gated graph readers; inline visuals |
| Prober | `probe` or `recall`, `ask_user_question`, `probe_done` | Read-only files, research/PDF dispatch; gated graph readers |
| Teacher | `quiz` or `explain`, `ask_user_question`, `plan_init` | Read-only files, research/PDF/demo/visual dispatch; `show_image` |
| Practitioner | `problem`, `conclude` | Read-only files, research/PDF dispatch; gated graph readers |

Mechanic choices, settings toggles, and readiness affect availability. Practice side tools are composed separately from teaching toggles. Claude-family agents can receive `send_to_user`. Argument healing precedes semantic validation; invalid calls return errors the model can correct.

Question tools validate and execute server-side, returning a synthetic terminating placeholder. It stops a clean question pose, including mixed tool batches, but is not saved. The actual learner answer becomes the call's result later: it arrives as an A2UI `action`, and the server validates and grades it (see below). `quiz`/`probe` options are shuffled with a seed derived from the call id; `explain`/`recall` are not graded in the client and expose the committed answer for model judgment. Sibling pending questions are answered without inference until the last is resolved.

A teaching conversation starts in the chat phase ([ADR 0013](adr/0013-la-charla-es-una-fase-no-un-tipo-de-chat.md)): the chat agent answers without probing and owns the framing. A matching successful `start_probe` result selects the prober and queues a wake carrying the framing (intent, time, the learner's request); a doubt, a reader passage or a retrieval attempt stays in chat. Records that predate the phase and already hold `probe`/`recall`/`probe_done` calls read as probing from the first of them.

A matching successful `probe_done` result selects the teacher and queues a fresh-agent handoff. A bare/refused call does not. Planning begins at that seam; displayed teaching begins at the first node-tagged `quiz`/`explain`, not `plan_init`. The plan is a validated Mermaid DAG, replaceable through `plan_init`. Current/visited positions derive from tagged calls, not grades. Waiting for the learner's natural reply to the plan is prompt doctrine, not an acceptance transaction.

Practice uses the same turn/persistence/recovery path, not a separate problem-set service. [`tools/practice.ts`](../src/agent/tools/practice.ts) commits a statement and solution with `problem`; `conclude` records the outcome and reveals that solution. A turn-scoped gate enforces one active problem. The post-conclusion pause is doctrine, not a terminating `conclude` result. Next adds an explicit marker. Practice outcomes are session evidence, not graph mastery; ordinary practice settlement skips extraction.

[Prompt composition](../src/agent/prompts/README.md) and [tool-content display recovery](tool-content-recovery.md) have separate references.

## Background work

Research, PDF, demo, and visual tools persist jobs, acknowledge dispatch, and start independent workers through [`subagents/runner.ts`](../src/agent/subagents/runner.ts). Demos are checked using the browser helper; visuals use render-and-inspect loops. PDF/SVG rendering is native; demo execution uses Electron's browser service with system Chrome fallback. Ordinary figure SVGs receive the same two render-only repairs as their display (a missing root namespace and HTML `&nbsp;`), then rasterize only with resvg. Annotation inputs remain strict. Saved SVGs/downloads are not rewritten. Native SVG parsing/rendering failures go to the visual-maker's existing revision/failure handling, never a browser fallback; unsupported content silently ignored by resvg is not rescued by another engine.

Worker completion and session delivery are separate. The worker saves its outcome and pending-delivery metadata before queueing a marker. [`server/jobs.ts`](../src/server/jobs.ts) delivers by steering a live agent at a native boundary or waking an idle, eligible session. Pending questions, pause, consent, or admission races can hold delivery. Only computing workers are abortable.

A marker in the **saved conversation** acknowledges delivery—not HTTP acceptance or visibility in a stream. Reconciliation avoids replaying saved results; restart recovery restores known pending obligations and can respawn unfinished builtin workers. Legacy terminal jobs without delivery metadata are not guessed into replay. Deleting a session discards its obligations.

This is single-process coordination over JSON files, not a transactional queue or exactly-once provider execution. In-memory composer steers do not have the same durability as job delivery.

### Shared worker-request admission

One process-global FIFO gate limits background **model request streams**, releasing each permit when the request ends, before tools or child waits—not after a whole agent finishes. Settings → Agent → Models → **Concurrent worker requests** (`agent.workerRequestConcurrency`) defaults to **8**, including when unset. Any positive safely representable whole integer is accepted without an arbitrary cap; invalid values are rejected, not clamped. A live increase drains queued requests immediately up to the limit; a decrease lets active requests finish and admits another only when the active count is below the new limit. Queued cancellation prevents provider dispatch.

Core extractor/auditor/research/demo/visual/PDF requests share the pool, even user-initiated tasks. Direct teacher/prober/practice requests and their compaction are excluded. `purpose` governs subscription consent, not worker classification. Routes and windows share a pool within one app-server process, never across independent server processes. Source-serial extraction chunks, the audit-through-merge consistency lock and the frontend three-file upload queue remain independent of this gate.

### Learner-image snapshots

`show_image` displays a local raster picture; `visual` with an image path annotates it. Both use the file-access policy and shared processing: input bounds of 25 MiB, 16 megapixels, and 8192px per side; off-thread orientation/metadata cleanup; stored PNG/JPEG bounded to 1600px per side and below 1 MiB of base64.

[`learner-image.ts`](../src/agent/tools/learner-image.ts) stores processed bytes under SHA-256 identities in `ChatRecord.imageSnapshots`, deduplicated per session. Cards and annotation SVGs reference snapshots, so moving the original does not break saved results. Session-scoped image reads resolve references; SVG downloads embed their image. The annotator edits a placeholder href, not base64, and uses static native rendering. Ordinary visual SVGs retain their existing behavior. Offline regression tests exercise snapshot storage, display, and payload delivery, not model-driven annotation quality.

## Knowledge graph and imports

The graph records objective propositions and jointly-entailing reasoning chains, not learner understanding levels. Construction is post-hoc and independent of the lesson plan:

```mermaid
flowchart LR
    SOURCE[Teacher prose or imported notes] --> EXTRACT[Extractor]
    EXTRACT --> AUDIT[Identity auditor]
    AUDIT --> MERGE[Deterministic merge and simplification]
    MERGE --> LEDGERS[Graph and coverage ledgers]
    LEDGERS --> VIEW[Canvas and chains view]
```

[`coverage.ts`](../src/core/coverage.ts) fingerprints teacher prose, including successful `send_to_user` text, by actual message ID. Learner text, thinking, questions, other tool results, and markers do not count. Automatic extraction is gated by `graph.enabled` and an uncovered-token threshold (default **4096**, minimum **500**). Rendering is a separate switch. Manual extraction/import routes do not themselves check the automatic-extraction switch.

The pipeline batches oldest uncovered messages without splitting one message. Trigger and batch budgets are distinct: current app wiring does not inject the configurable trigger value as the batch budget. Each source's batches run serially; cross-source work can overlap under the shared request-level admission gate. A process-wide FIFO lock serializes audit through merge. These registries survive module entries through `globalThis`, not separate server processes.

The [extractor](../src/agent/subagents/extraction.ts) reads source text and proposes anchored propositions/chains. The auditor sees propositions and the current graph, not source passages or chains, and submits identity links. The deterministic merger resolves identities/endpoints, unions provenance, deduplicates arguments, simplifies redundant chains, and checkpoints coverage after graph writes. Failed stages leave material uncovered; completed chunks and usage survive later failure/abort. Ordered ledger operations are not an atomic multi-file transaction.

### Notes and source organization

`POST /api/graph/import` feeds text or locally converted PDF Markdown into the same pipeline, without chat-message anchors. Before source registration or extraction, the route enforces the shared filename-extension list, recognizes PDFs by their `%PDF-` header, and refuses other files containing a zero byte in the first 8 KiB. Non-PDF files are decoded as UTF-8; the zero-byte rule is a limited binary-file heuristic, not complete text or encoding validation. The [import UI](../components/notes-import.tsx) queues one request per supported file, up to three in flight. Files are capped at 25 MiB; server aggregate file bytes per request are also capped at 25 MiB, with a 26 MiB multipart/proxy bound. PDF conversion has no OCR; skipped image-only pages and scanner caveats are reported.

Source identity hashes the original path/name; safe folder-relative paths can be supplied alongside matching filenames. Renaming or reorganizing a displayed source does not change its identity. Every explicit import processes the whole file, even unchanged text; retry is not exactly-once processing. Same-source overlap is refused as busy. Per-file outcomes distinguish completed, partial, failed, aborted, and busy; zero findings can still be a completed import.

`graph/source-organization.json` holds display overrides and folder placement, not original file contents. Folder imports reconstruct directories containing supported files. Organization is separate from session-sidebar placement. Both the chains browser and practice’s node picker hide practice-session source rows; this is a read projection, not deletion of conversations, graph contributions or placements. Folder selection excludes those hidden sources. Empty source names are muted in place, using full contents rather than search-filtered counts. Ordinary chains-view selection selects sources/folders, including descendants hidden by search; practice can select finer-grained graph material.

Deleting sources removes their graph contributions while preserving knowledge supported elsewhere. Deleting conversations too is an explicit, unchecked-by-default option. Extraction/live-work preflights prevent conflicting deletion; filesystem failures can leave reported partial progress. Source organization uses validated operation-based updates. These guarantees are not a transaction across all graph/session files.

### Read model and other writers

[`graphSnapshot`](../src/core/graph.ts) derives the presentation without starting extraction. Single-premise arguments draw direct arrows; joint premises produce geometry junctions, not extra stored propositions. Clusters derive from birth-source provenance, not embeddings, Louvain, or LLM naming. Layout/render settings are server-persisted; camera state is device-local.

Prober/practice graph tools require both graph and graph-tool switches; the teacher has no graph-reader registry. Explicit graph selections at session creation are a separate context path, not automatic semantic top-K injection.

Extraction is the construction writer, not the only mutation: source/session/node deletion, simplification, and position commits also write graph files. Deleting a proposition removes chains using it; preserving graph on session deletion retains provenance while removing extraction bookkeeping.

## Storage and notifications

[`config.ts`](../config.ts) anchors immutable prompt assets to the application root and mutable state to `LH_DATA_DIR` (default repo `data/`). Storage ports are semantic interfaces in [`ports.ts`](../src/core/ports.ts).

| Data | Files |
| --- | --- |
| Conversations, plans, usage, image snapshots, side questions | `chats/*.json` |
| Worker computation and delivery obligations | `jobs/*.json` |
| Propositions, chains, checkpoints, coverage | `graph/{nodes,chains,sessions,coverage}.jsonl` |
| Sources, organization, positions, render preferences | JSON maps under `graph/` |
| Preferences and prompt overrides | `settings.json`, `prompts/` |
| Estudio records (spaces, plans, units, notebooks, library) | `estudio/` |
| Keys and custom-endpoint binding | Separate `auth.json`, selected by `LH_AUTH_FILE` |

Adapters use synchronous filesystem operations. JSONL reads skip corrupt/invalid lines; graph derivation merges repeated assertions. Some replacements use temp-file rename, but ordinary whole-file writes are not database transactions. Same-event-loop serialization is not cross-process locking or crash atomicity. Use **one server owner per data/auth profile**.

Chats and graph-family files have separate version guards; absent stamps read as v1, and newer versions are refused. Positions are rebuildable and unstamped. Settings have their own version/sanitization policy. Format counters are not app versions. Golden fixtures exercise compatibility. Graph-store initialization removes retired ledgers, so importing stores is not a universally read-only inspection method.

`/api/chats/:id/stream` is a turn/view stream. `/api/events` is a separate window-level notification stream: an ephemeral, process-local signal to fetch canonical data. [`SERVER_EVENT_TYPES`](../src/core/events.ts) is the event vocabulary. Consumers debounce and refetch on reconnect; notifications have no durable replay. A live turn's terminal controls settlement adoption so a notification fetch does not overwrite partial state. Settlement signals the end of work, not proof of a successful disk write.

## Host and providers

Packaged Electron launches a private standalone Next child on loopback, sets data/auth paths, and loads a sandboxed renderer. Its navigation/permission and credential transport guards are desktop boundaries, not web multi-user authentication. [Desktop releases](desktop-release.md) covers tracing/packaging checks.

[`models.ts`](../src/agent/models.ts) composes Pi providers and app bridges. Strong/Cheap/Vision slots have no factory model pins. Sessions retain explicit choices; background roles resolve independently. Missing configuration/readiness refuses rather than silently choosing another provider.

API environment values override saved keys. Packaged subscription refresh credentials stay in Electron main; web/dev uses server-owned connection files. Subscription routes do not fall back to API billing. [Claude Code](claude-code.md) retains native CLI authentication/routing but bridges Aude tools; [custom endpoints](custom-providers.md) bind authorization to URL/mode and resolve settings per operation. Neither route has inferred zero-dollar pricing. [Accounting](compaction-accounting.md) owns context/cache/cost semantics.

### File access and external services

Read-only file tools are **denied by default**: with no saved preferences the agent reads nothing. What it can read is the union of the folders in Settings (`agent.fileAccess.folders`) and the files and folders the learner attached to the conversation of that call (the chat travels with `AsyncLocalStorage`; outside a chat there are no chat grants). An explicit `restricted: false` opens the whole disk except protected locations; Settings then shows a persistent warning with a "Limitar" action. Walk exclusions reduce noise; they are not access authority. Session attachments carry local paths rather than uploads.

**Widening needs a native gesture.** A folder in Settings, a file or folder attached to a chat, and turning the restriction off each need a signed single-use token minted by the Electron main process ([`electron/concesiones-ipc.cjs`](../electron/concesiones-ipc.cjs), [`electron/concesiones.cjs`](../electron/concesiones.cjs)) after a native dialog, a picker or a drop; the server verifies it ([`src/server/concesiones.ts`](../src/server/concesiones.ts)). The key derives from the desktop secret, which the renderer never sees: an HTTP request with the desktop header is not enough, because every renderer `fetch` carries it, and `PUT /api/settings/agent` refuses to widen in desktop mode (403). The preload exposes only gesture-backed functions (`concederArchivos(files)`, which resolves real `File` objects with `webUtils.getPathForFile`; `chooseAttachmentFolder`, `elegirCarpetaPermitida`, `confirmarAccesoAmplio`, `permitirInvestigar(chatId)`), never one that accepts a path as text. Tokens last 5 minutes, except `chat-path` (30), and are redeemed once: attached paths are redeemed with `POST /api/chats/[id]/concesiones`; with no chat yet (home, new-session draft) the tokens stay with the draft and `SessionStarter` redeems them right after creating the chat and before the first message is handed over, and a failed redemption stops the send with a notice. Narrowing (revoking a chat grant, removing a folder, restricting) is plain HTTP, from the "Archivos permitidos en esta conversación" list in the attach menu and from Settings. The browser-only mode (no desktop secret, no `window.lh`) keeps its documented trust model: typed folders are allowed. The external development server (`LH_DEV_URL`) has no secret, so the native flow answers "not available" there.

**Reading is not disclosing.** The only path from the agent to the internet is the `research` job: the tutor writes a question, an isolated researcher sub-agent with only `web_search`, `web_fetch` and `web_fetch_pdf` answers it. The researcher has no file access, so what it can disclose is bounded by the question text plus what it can encode into URLs. Two controls close those two channels, with no content scanning and no data-level tracking:

- *URL provenance* ([`url-provenance.ts`](../src/agent/tools/url-provenance.ts)). `web_fetch` and `web_fetch_pdf` open a URL only if it appeared verbatim, after normalization (parsed; fragment dropped; scheme and host lower-cased; default port removed; path and query exact; URLs with credentials never), in a `web_search` result of that job, in a link of a page already fetched in that job (what the tool returned to the model, relative links resolved against the page), or in a message the learner wrote in the job's conversation. A URL that appears only in the question or in model text is refused with a tool error that says to search instead; a query-string change is a different URL. The set is per job, created where the job builds its tools. Redirects are followed by hand in [`safe-fetch.ts`](../src/agent/tools/safe-fetch.ts): at most 5 hops, http(s) only, every hop through the same address-checked connector (the per-connection peer check), the hop's host logged. A redirect target needs no provenance because the remote server chose it, not the model. Where the egress goes: search queries to the configured search provider; page requests to the site, or, when a page needs a reader service, its URL to `r.jina.ai`, which only happens after the provenance check.
- *Private-data mark and disclosure grant.* The first time a file tool (`read`, `ls`, `find`, `grep`, `show_image`, a `pdf` dispatch, a `visual` dispatch with a learner image) returns a successful result in a conversation, the chat record gets a sticky `datosPrivados` mark (set in one place, the wrapper in [`concesiones-chat.ts`](../src/agent/tools/concesiones-chat.ts); a branch inherits it, and records that predate the mark are marked when their history holds a successful read). In a marked conversation without a grant, `research` does not create the job and returns a tool error saying the learner must allow it; teacher, prober and practice share that dispatch. The learner allows it with a button (in the attach menu and where the refusal appears in the thread): `window.lh.permitirInvestigar(chatId)` opens a native dialog in the main process that says the questions may include information from the conversation's files and go to the configured search provider and the sites consulted (and `r.jina.ai`), Cancel by default; confirming mints a `research-disclosure` token for that chat, redeemed with `POST /api/chats/[id]/divulgacion` (the token's chat must match the route). The grant (`divulgacionInvestigacion`, ISO date) is per conversation and revocable with `DELETE` and no token. In the browser-only mode the grant is a plain `POST` without a token, under the documented trust model of that mode.

Residual risk: the question is written by a model that has read the files, and the learner's permission is for the conversation, not for each question; a link the learner clicks is also outside these controls.

The **sensitive-path guard** refuses known private home locations, `.env` files, configured auth/subscription files, recognized credential temporary files and key-material file names anywhere. It checks named/canonical paths and aliases; walks skip protected locations; it also holds inside a granted folder. It is path-based defense in depth, not a content scanner or sandbox. Other sensitive files and learning records can remain readable inside what was granted. See [`fs-shared.ts`](../src/agent/tools/fs-shared.ts).

**Subprocesses, logs and limits.** The server's `process.env` holds the provider keys (reflected by `src/server/keys.ts`) and the desktop secret, so no child inherits it: [`entorno-hijo.ts`](../src/core/entorno-hijo.ts) (mirrored in `electron/entorno-hijo.cjs`, checked by `tests/entorno-hijo.test.ts`) gives each type (`git`, `kbol`, `uv-sync`, `python-di`, `stt`, `minimo`, `ayudante-navegador`) an explicit allowlist, and `browserServiceSpawnEnv` uses the helper's, which never carries `ELECTRON_RUN_AS_NODE`. `git` and `uv` are launched by absolute path only ([`ejecutable.ts`](../src/core/ejecutable.ts)). Every allow or deny of a file tool, a researcher URL (and each redirect hop), `research` and a grant token writes one `[seguridad] {json}` line ([`decision-seguridad.ts`](../src/core/decision-seguridad.ts): labelled path or host only, never content) to the server output, and the shell forwards that and its own lines to `main.log` through the redactor. Bodies read from the network or from a request go through [`cuerpo-acotado.ts`](../src/core/cuerpo-acotado.ts) (stream with a limit, cancelled when exceeded); `grep` runs the model's regex in a worker with a 2 s limit per file. DevTools exist only when `app.isPackaged` is false.

File/PDF/visual images share image postprocessing. Search supports Tavily, Brave, Exa, Firecrawl, and hosted Ollama adapters; page fetching is independent, does not need a search key and follows the URL-provenance rule above. Dictation transcribes audio locally with the Parakeet speech model, run through whisper.cpp's `parakeet-cli` ([`stt.ts`](../src/server/stt.ts)); audio does not leave the computer (only the model is downloaded, once, on request). These external effects are not isolated by a scratch data directory alone.

## Agent UI: A2UI surfaces

Everything structured the agent shows quien estudia goes through [A2UI](https://github.com/a2ui-project/a2ui) v1.0 or is a trace; `chat.tsx` still dispatches by tool, but only to surfaces and traces; the question dock, the practice dock and the replaced per-tool cards no longer exist, and the dock that remains hosts the composer and, while a question or problem waits, one status line ([ADR 0008](adr/0008-superficies-a2ui-en-el-resultado-de-la-herramienta.md)). The model never composes UI: it presents with Markdown, and everything interactive comes from typed tools whose server-side template builds the surface.

- **Catalogs.** Two catalogs of high-level components, defined with zod in `src/core/a2ui/*.api.ts` (content and actions only) and implemented in React in `components/a2ui/`. `nucleo`: `Pregunta` (`quiz`, `probe`, `ask_user_question`), `Explicacion` (`explain`, `recall`), `Problema`, `Trabajo` (research, PDF, demo and visual dispatch) and `Imagen`. `estudio`: the tutor's proposals and drawings (`PropuestaDePlan`, `CambioDelPlan`, `PropuestaDeCapacidad`, `CierreDeBloque`, `BorradorDeConocimiento`, `OfertaDelMargen`, `DibujoDelTutor`, `RecomendacionDelTutor`). There is no catalog API for plugins.
- **Transport.** A surface is a self-contained `createSurface` with `surfaceId` equal to the `toolCallId` (for `Problema` and `Trabajo`, the id of the call that originates it, carried by a later result). The SSE gets no new events. The pending version of a question is not saved: the client derives it from the call's arguments with a template shared with the server. The answered version travels in the `details` of the answer's result, and the transcript paints the last version of each `surfaceId` ([`propietarios.ts`](../src/core/a2ui/propietarios.ts) selects it). The model reads only the result's text `content`, never a surface.
- **Actions.** The renderer's `action` message goes to the server as the one client input `a2ui-action`. Before composing the turn, `despacharAccionA2ui` hands it to the tool that owns the surface, which validates and grades it, and the turn then composes with that tool's result (internally a native `answer`, or for a `Problema` attempt a `thinking` marker). The browser does not send `answer` or `thinking` itself (`EntradaDeCliente` in [`input-events.ts`](../src/core/input-events.ts)). Domain actions with no turn (accept or discard a proposal) are local `rendererOnly` functions that call the app's API.
- **Outside a turn.** Estudio proposals and drawings are the projection of their domain record: the surface is built from the record and its state (pending, accepted, discarded, expired) is read from it, in the chat and on the plan, unit and notebook pages alike. A change announces itself on `/api/events` and the page re-reads.
- **One renderer per surface.** Each mounted surface owns a `MessageProcessor` ([`anfitrion-de-superficies.tsx`](../components/a2ui/anfitrion-de-superficies.tsx)); the renderer is loaded with `next/dynamic({ ssr: false })`, and Markdown inside a surface uses the chat's own sanitizing pipeline.
- **Traces stay traces.** `probe_done`, `conclude`, a subagent abort or delivery failure, and the generic tool-call card are transcript chrome, not surfaces. A call whose surface cannot be painted falls back to a minimal card (`PreguntaRota`, with "Descartar" only for the pending question that holds the turn).
- **Old conversations** are read through adapters from the old part to a surface (`pregunta-antigua.ts`, `explicacion-antigua.ts`, `trabajo-antiguo.ts`) without rewriting the record.

## Estudio in the core

Estudio is part of the core, not an extension ([ADR 0009](adr/0009-sin-sistema-de-plugins-estudio-en-el-nucleo.md)): there is no plugin host, no `ctx.*` API and no community origin. Its domain code lives in `src/estudio`; the server composition in `src/server/estudio.ts` hands it the core's conversation store, model calls and event bus, and the frontend reaches its operations through the `/api/estudio` RPC route. Its records live in `<learning data>/estudio/`; installations that still have the old `core-plugin-data/estudio/` folder are migrated at startup by `src/server/migrar-datos-estudio.ts`, which also removes the leftovers of the retired plugin system.

Estudio adds per-turn instructions and its own Pi tools to the agent without replacing the builtin ones. It listens to `chats-changed` and `turn-settled` on the core event bus and announces its own writes with the `estudio-changed` event, so open screens re-read their authoritative state.

Questions and practice problems are native and painted as A2UI surfaces; the submission runner (reservation, stale checks, model-epoch cancellation) guards the composer's sends. Old conversations that still carry parts of retired tools render through the generic tool card, and the `coding_question` and `coding_problem` calls of the retired coding-questions plugin render as one trace line, "Pregunta de código (ya no disponible)", with the statement when the call has one.

## Shared dialog and interaction foundation

Native dialogs and anchored popups share [`interaction-layers.tsx`](../components/interaction-layers.tsx). Escape belongs to one eligible topmost owner; covered scopes cannot submit, dictate, or steal focus. Dialogs use the shared host frame. Settings has a single host-owned instance. Focus entry/return respects newer owners. See the [dialog and overlay contract](dialog-overlay-contract.md).

## Verification starting points

Tests use injected engines/ports, fake transports, and renderer seams. Start with `chat-flow`, `session-core`, `turn-recovery`, `job-delivery-recovery`, `extraction`, `notes-import-route`, `practice-flow`, `prompt-overrides`, `golden-fixtures`, and `estudio-*` under `tests/`. Fixture checks establish their exercised contracts, not live account entitlements, teaching quality, or cross-process durability. Commands and runtime prerequisites belong in [Development](development.md#checks).
