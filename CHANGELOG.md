# Changelog

All notable changes to Aude (formerly HarnessAcademico). The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). For changes before the fork, see the [LearnHarness releases](https://github.com/amosblomqvist/learnharness/releases).

## [Unreleased]

### Changed

- The home page asks one question, *¿Qué quieres aprender hoy?* ("What do you want to learn today?"), with *Continuar aprendiendo* and up to three suggestions. The greeting, the date picker, *Acciones rápidas*, *Plan en curso* and *Actividad reciente* are gone, and the side cards only show when they have something to say.
- The sidebar starts with *Nueva conversación* and lists your latest conversations under *Recientes*. *Progreso* and *Conocimiento* move under *Más* and show once they have content, and an empty *Favoritos* no longer takes space.
- *Por decidir* and *Recomendaciones* are now one entry, *Pendiente* ("Pending"), shown only while something waits for you.
- The days you studied this week move from the home page to *Progreso*, and show once you have studied on at least seven days.
- *Repetir el tutorial* and *Recorrer la app* are no longer in the palette (Ctrl+K); they stay in Settings and in the *Ayuda* menu.
- After an attempt you marked as a failure, the suggested step of a Unit also names the Requirements that need work and says why: their last attempt failed, their review is due or they have no attempts yet. Requirements that are up to date are not named, and the suggested action stays the same.
- The tutor now searches your study with key terms in Spanish and in English in the same query. The search matches exact words, so a question in one language used to miss sources written in the other.

## [0.9.0] - 2026-12-28

A calmer chat: one pill to write in, nothing on screen until it is needed.

### Changed

- The conversation header is a thin bar: a small title with a ▾ menu (rename, export as Markdown, lesson map) and the phase next to it.
- Messages no longer carry a "Tutor" label: yours sit in a bubble on the right, the tutor's run across the column without a box. Messages sent by a button (*Empezar*, asking for a proposal) show as a discreet line, and skipped questions leave no trace.
- The composer is a single pill: "+" to attach files, a folder or a drawing, the text, one label with the model and level, a microphone icon and send. The context and cost figures now show only with *Mostrar detalles técnicos*.
- An empty conversation asks "¿Qué quieres aprender hoy?" (the English texts are gone) and offers up to three suggestions: *Empezar* or *Continuar* the next topic of your plan, review what is due today, or ask a question.
- In a single-answer question that is not graded, choosing an option sends it; you no longer press *Enviar* as well. Questions that allow several answers, or where you are writing your own answer or reasoning, work as before.
- If the model of a conversation has been retired, the error says so and offers *Elegir otro modelo* instead of *Reintentar*.
- The two fixed message-navigation arrows are gone (Alt+↑ and Alt+↓ still work); only the "go to the end" arrow remains.
- Tables in the tutor's answers have no box and no column lines.
- The parts of one tutor turn (activity, plan change, text) sit together without divider lines; the large gap is only between turns.
- A block closing reads in plain words (*Qué ha cambiado*, *Te queda la duda*) instead of "Δ" and "?", and says nothing about doubts when there are none.
- The "+" menu always lists *Archivos* and *Carpeta*; in the browser they are disabled and it says why.
- *Mostrar razonamiento* is merged into *Mostrar detalles técnicos*, which now includes the model's reasoning. A stored value of the old setting is ignored.
- A goal the tutor proposes for a Unit now stands out as a proposal waiting for your answer: it says who wrote it, uses *Qué podrás hacer* and *Cómo lo sabrás*, shows a criterion with numbered parts as a list, and *Aceptar* is the only primary action on the page. A Unit the tutor proposes in the chat looks the same.
- Once accepted, a long criterion stays folded under *Cómo lo sabrás* in the Unit page. Its sections are evenly spaced, the empty *Fuentes* section offers a single way to the library, and a notebook without notes no longer says "0 notas".

### Fixed

- Starting a probe no longer shows as "Usó una herramienta", and the chat no longer names a separate "Sondeador".
- Scanned PDF pages are no longer blank when the tutor looks at them. This does not add text recognition (OCR).
- Conversations with Claude Code no longer inherit the permission mode set in your own Claude Code settings, and starting it no longer opens a console window on Windows.
- When a Claude Code conversation is resumed from its history, earlier tool calls carry the names the model can actually call.
- Compacting a long conversation no longer keeps a failed or stopped answer as the start of the recent part.

## [0.8.0] - 2026-12-22

A plan now leads straight to work: one *Empezar* per topic opens the conversation, and the plan, Unit and chat pages show less.

### Changed

- Each topic in a plan now has one action: *Empezar* (creates its Unit and opens the conversation with the first message already sent) or *Continuar* (opens the Unit). It is always visible on the next topic, and on hover or keyboard focus on the rest. A conversation opened with *Empezar* asks only how much time you have, not what you want to do.
- A new Unit suggests writing what you already know before defining its goal; defining it is only suggested after its first conversation, and the tutor proposes *Capacidad* and *Criterio* at the end of the probe.
- The plan page is lighter: no progress bar at zero, no type chips or empty dates, filters only with more than ten elements, no *Configuración* tab (its actions are in the «…» menu), and an empty plan shows only two actions, adding a topic or asking the tutor.
- The Unit page has a single primary action (the suggested step until it is done, then *Estudiar con el tutor*), shows only the current phase (the others under *Ver otras partes de la unidad*), labels the goal *Qué podrás hacer* and *Cómo lo sabrás*, drops the *Tuyo* and *Calculado* tags, empty sections and the status pill, and merges the context panel and quick actions into one list.
- In the chat, the tutor's activity (the tools it consults and its own reasoning) is now one readable line, for example "Consultó tu plan · Buscó en tu estudio (1 resultado)", instead of raw tool inputs and outputs and the model's reasoning in English. A tool that failed says so in plain words, and a tool without a readable name shows as "Usó una herramienta". Questions, proposals and interactive cards are unchanged.
- The reading text, the conversation included, now defaults to 14 px, the same size as the sidebar. The *Tamaño de la letra de lectura* setting keeps working; a size you had already chosen is not touched.
- In a conversation, the title and the phase label now sit in the same centred column as the messages and the composer, aligned with its left edge, instead of against the panel's corner.
- In the sidebar, a topic without a Unit now opens its plan scrolled to that topic, with the row briefly highlighted. Topics that have a Unit still open the Unit, and the plan itself still opens the plan.

### Added

- A new setting, "Mostrar detalles técnicos" (Ajustes, Apariencia, off by default), brings back the full detail: each tool's input and output, and the model's reasoning.
- When a dictation ends without text, the dictation bar and the notebook header say so in plain words: either the microphone gave no signal (the recorded audio is checked for any sound), or audio was heard but nothing was understood, which also points to Settings.
- Settings → General → *Dictado por voz* now states that dictation detects the language by itself, that it cannot be forced, and which 25 languages it understands.

## [0.7.0] - 2026-12-16

Teaching conversations open with a chat before any probing, the tutor no longer talks you out of a review that is due today, and annotated lines can be opened from the keyboard.

### Added

- Every teaching conversation starts in a *Charla* (chat) phase, answered by the tutor without the probe's doctrine. A doubt, a passage or an attempt stays in the chat; the probe starts only when you ask to begin (or press *Empezar*), and the tutor hands over to it. Conversations that had already started probing stay in the probe.
- In the line reader, the first line of each annotated passage is a button: Tab reaches it and Enter or Space opens its note, with a visible focus ring. The line keeps its focus while you scroll a long, virtualized text.

### Changed

- When a conversation opens from a Unit whose review is due today or overdue, the tutor is told so in words, and that the app's date decides: it no longer advises postponing it.
- Dependencies updated, including Electron 44.12.2. Next.js, sharp and Chart.js stay at their previous versions for now.

### Fixed

- Two tests no longer write chats into the repository's `data/` folder.

## [0.6.0] - 2026-12-14

The tutor knows what you decided on its proposals, model errors say what happened in Spanish, and the type follows one scale.

### Added

- What you decided on the tutor's proposals in a conversation reaches it before your next message: plans and plan changes applied or discarded, suggested capabilities and Requirements, Units accepted or discarded and drafts confirmed or discarded. Each decision is reported once and shows nothing in the chat.
- The tutor can name the topic a proposed Unit belongs to. When you accept it, the Unit attaches to that topic instead of adding a new one, as long as the topic still exists and has no Unit.
- A frozen attempt without the model's contrast says so and offers *Pedir el contraste* ("Ask for the contrast"), also after reloading. You can still grade it without one.

### Changed

- The next review says where it stands: due today, overdue by some days or in some days, both in what the tutor reads and in the practice line of the chat (*hoy*, *vencido*).
- A call to a model with an API key is cancelled after 90 seconds without receiving anything, and ends as an error you can retry. ChatGPT, subscriptions and Claude Code are left out, because they run the app's tools inside the same call.
- Provider errors are explained in Spanish, with what to do: quota used up, model not available, service overloaded, key rejected, no activity or other. The original text stays folded under *Detalles* ("Details"), in the chat and on the practice screens.
- When a task or contrast from the model is invalid, the session log records why (no readable reply, or which rule of the format failed) with the start of the reply, and the screen shows the reason under *Detalles*.
- One type scale across the app, from the design guide: two weights (400 and 600), section headings in sentence case, capitals only for short labels, no faded grey and nothing below 12 px. Page titles are at 600. The smallest size for topic labels in the graph is now 12 px.

### Fixed

- On a frozen attempt, the model's contrast no longer overlaps the rubric of the reference.
- Creating a plan on the Plans page no longer drags you to it after you have already moved elsewhere.
- Errors from a model on the practice screens no longer show raw JSON.

## [0.5.0] - 2026-12-14

The tutor knows what you practised, and a lesson no longer leaves a second plan behind.

### Added

- In a conversation tied to a Unit, the Unit's practice reaches the tutor before your next message: graded attempts (how many, the last one's date and fidelity) and the next review. It is added only when that changed since the last time, the chat shows it as one line (*Práctica de «…»* ("Practice of «…»")), and the tutor reads it as part of the conversation without having to look it up.
- The study state the tutor reads lists, for each Unit, its graded attempts and the next review.

### Changed

- When you ask the tutor to keep the day's work or to ask you again another day, it checks your practice first: if the Unit already has a graded attempt it names the next review instead of asking you to practise again.

### Fixed

- Accepting what the tutor proposes no longer creates a second plan next to an empty one you had just made: while the space has an active plan with no elements, the tutor fills that plan instead of proposing a new one.

## [0.4.0] - 2026-12-12

The pedagogical layer: the tutor and the study screens now keep apart what you declared, what the app calculates and what the model reads, and the lesson can create its own Unit. Records can be replaced, edited and retired, and more kinds of files can be a source.

### Added

- The lesson proposes its Unit. When a conversation has no Unit, the tutor can propose one (`estudio_proponer_unidad`) on a card; accepting it activates the Unit, adds it as a topic to an active plan and ties the conversation to it, and discarding it archives the Unit and leaves the chat free. The card that closes a block now offers *Practicar esta unidad* ("Practise this unit"). The tool is offered to the lesson tutor only.
- *Requisito* ("Requirement") between Units: a Unit you should work on before another, declared by you or proposed by the tutor and confirmed by you like any proposal. It never blocks or reorders anything; it only appears as the reason for a suggested step (*Conviene antes: …*) and in what the tutor sees. A cycle, including a Unit requiring itself, is rejected on save.
- Replace, edit and retire records. A confirmed fact is never edited: a new fact with its own verified quote can replace it, the old one stays visible as superseded (not as wrong), search reads only the current version, and what still cites the old one is flagged. Entities, questions and syntheses can be edited from the node panel; a record that nothing else cites can be retired, which deletes it in a commit of its own so the history keeps it. Tasks built on a retired or superseded record are not touched but are flagged on the attempt screen. A record affected by an open discrepancy question shows as *Discutido* ("Discussed"), and retiring that question is offered when its fact is replaced. The tutor never retires or edits records.
- Correct a self-grade: a graded attempt offers *Corregir mi valoración* ("Correct my grade"). The latest grade drives the stage and the calendar, earlier ones stay visible as *Valoración anterior conservada* ("Previous grade kept"), and the regulator trace marks a corrected grade.
- Progress and the Unit page label every block with its origin: *Tuyo* ("Yours", what you declared), *Calculado* ("Calculated", with its rule and the attempts behind it) or *Lectura del modelo* ("Model reading", with its authorship). Without graded attempts they say *Sin evidencia* ("No evidence") instead of showing a level, and the calibration verdict appears only with five or more eligible attempts, next to their count. The Unit page also shows the regulator trace, how a review date is computed, the coverage of task types and how often you asked for help.
- The attempt screen no longer preselects a failure type: you pick it, and the model's reading is shown apart as its own. The tutor's briefing cites only the failure type you chose, and labels conversation summaries as the model's reading.
- A Unit with no Capacity or Criterion gets a proposed *definir* ("define") step, with two ways out (write it in place or ask the tutor for a proposal) and a warning, also on the attempt screen, while the rubric is deduced by the model. Nothing blocks practice.
- A dated *Hito* ("Milestone") can shorten a review so it falls before the first pending milestone that follows the Unit's topic. It cuts to a fraction of the time left (20 %, an adjustable hypothesis), never below one day, and never lengthens a review; the trace shows the cut.
- More kinds of sources. PowerPoint, Word, spreadsheet and HTML files are converted through Document Intelligence (a slide is a page; the others are cited by lines of the converted Markdown, as a derived source whose quality is not evaluated), and text, Markdown and code files are added directly and cited by numbered lines. The reader shows them as one continuous view with line numbers, an outline when there are headings, a jump to a line range and selection of a passage by its lines; you can note, search and discuss passages, and the tutor can propose a fact by lines. Long texts are virtualised and annotated passages highlighted. Audio, video, images, binary data, the old Office formats and a PDF with no text layer are refused with a clear message, and the Library and the tutorial name every readable format.
- The Draft card warns when it reuses an entity born in another Space. Entity classes are now open and normalised, and the tutor sees the classes in use.
- Offline tutor bench: a set of reference cases (precedence, quality and alignment of the rubric, the tutor's autonomy, Domain cases with synthetic files) that checks changes to the tutor's instructions before they ship.
- `npm run ci` runs the checks locally (`--full` adds the standalone build and smoke tests), with a pre-push hook for `main`; Windows-only test failures already known are listed in `scripts/ci-known-failures.win32.txt`.
- The English first-steps documentation has English demos, with their sources under `tools/demos`, and the README and the architecture reference gain infographics.

### Changed

- The tutor's instructions follow a precedence rule (study context, then the Study instructions, then the native doctrine) and add reading lenses (Bloom, DOK, SOLO, ICAP), a quality reading before proposing a Capacity, Criterion or plan, and an alignment reading that is offered, not a gate. The tutor keeps your work yours, does not conclude why you failed, names what the sources do not settle instead of filling it in, flags sources that differ, and does not claim anything is saved unless a tool saved it. Every change stays a proposal.
- The task generator follows the Unit's Criterio: with one, the task asks what it says and the rubric comes from its points; without one, it keeps deducing from the Capacity or the title.
- Two new ADRs (0011, 0012) and glossary terms (Dominio, Requisito, Rúbrica, Alineación, Corrección, Sustitución, Retirada, Derivado, Interpretación, Declarado, Origen) record that the three knowledge spaces are roles over what already exists, not separate stores, and that an interpretation by the model informs but never advances your state. ADR 0006 is updated for the knowledge graph over KBOL.
- The GitHub CI workflow is manual only (`workflow_dispatch`); the checks run locally with `npm run ci`.
- `desktop:dist` no longer carries the upstream author's notarization profile: signing and notarization take their credentials from the environment.
- The old assessment module and the always-empty `checkIds`/`graphNodeIds` of the Unit are removed; older records that still carry them read and save without them.
- Commit messages, pull requests and public docs are written in English; `THIRD-PARTY.md` is translated.

### Fixed

- `arrancar.ps1` no longer fails on a stray backspace character in a path.
- A Markdown code fence now closes only with a run at least as long as the one that opened it.
- A retirement that was committed stays successful when its birth record cannot be moved to the bin.
- Retiring a record no longer leaks its state to other nodes in the panel.
- Reading a Unit no longer reads the plans once per Unit but once per read.
- The local CI gets a clean git environment when it runs from a hook.

## [0.3.0] - 2026-12-09

The first public release under the name Aude. Version 0.2.0 was prepared but never published; its changes are part of this release.

### Added

- Inline visuals in the lesson and in free conversation ([ADR 0010](docs/adr/0010-genui-politica-widget-y-explorador.md)). `widget`: the tutor draws an SVG or HTML fragment that renders in place, in a sandboxed frame with the app's theme (no access to the app, its data or the network; scripts only from the local KaTeX and Chart.js copies under /vendor/). `explore_function`: for a quantity that depends on a parameter, the tutor describes the function as data, the server compiles it with a safe expression interpreter and computes the initial readouts, and the learner moves sliders without a new turn.

- The installer ships `uv` and a portable git (MinGit), pinned by SHA-256 (`scripts/tools-fetch.mjs`), so a new machine needs nothing installed by hand. The app uses your own git when it finds one, and a `uv` set in `rutas.json` wins over the bundled one.
- The app downloads the pinned KBOL (v0.13.1, about 15 MB) by itself in the background, checks its SHA-256 and prepares it in `%LOCALAPPDATA%\Aude\kbol\0.13.1`. A failure is logged and retried at the next launch; it never blocks the app.
- *Preparar la lectura de PDF (≈1,3 GB)* ("Prepare PDF reading"), in Settings and where importing a PDF says it is missing, installs Docling only on request, with progress, cancellation and retry. The rest of the app works without it.
- On a machine with no knowledge base, the app installs the `pre-commit` hook itself in the new repository.
- Local dictation in the chat and in notebooks, with the Parakeet speech model run through whisper.cpp on your machine (no audio leaves it); the engine ships in the installer and the model (about 670 MB) is downloaded on request, see below. It replaces the previous dictation through a cloud service.
- *Preparar el dictado (≈670 MB)* ("Prepare dictation"), in Settings → General and in the dialog that opens when you press the microphone or Ctrl+D without the speech model, downloads the model only on request, as PDF reading does: to `%LOCALAPPDATA%\Aude\dictado\parakeet-tdt-0.6b-v3-q8_0`, outside your data, checking its size and SHA-256, with progress, cancellation, retry and resume (a cancelled or interrupted download keeps its partial file; a file that does not match is discarded). Pressing the microphone without the model no longer records: it offers the download. The model is fetched from a pinned Hugging Face revision, not from `main`, so its hash cannot change over time.
- Automatic updates: the app checks the public GitHub Releases page on start and every 6 hours, downloads the new installer in the background and installs it when you close the app. It sends nothing about you and can be turned off in Settings → General (*Actualizaciones automáticas*, "Automatic updates"). This reverses the 0.1.0 removal of automatic updates.
- Guided interactive tutorial on first launch: it highlights the real interface (the rest is dimmed) and moves on when you actually do each thing: connect a model, optionally prepare PDF reading and voice dictation, create a space and a plan, ask the tutor in a notebook, and practise. Steps already done are skipped. After the plan, a "Conoce la app" ("Get to know the app") tour navigates to each sidebar section (spaces, search, *Por decidir* ("To decide"), *Inicio* (Home), *Planes* (Plans), *Biblioteca* (Library), *Cuadernos* (Notebooks), *Conversaciones* (Conversations), *Conocimiento* (Knowledge), *Progreso* (Progress), *Recomendaciones* (Recommendations), Settings; Conocimiento has five steps on how knowledge is managed: what the base holds, where it comes from, where you confirm it and how to read the graph and a node), highlights its most significant element and explains it in up to three sentences; it moves with Next/Previous, "Saltar el recorrido" ("Skip the tour") skips the block, and it counts as "Conoce la app · n de 16" apart from "Paso n de 7". It opens a folded sidebar and, if a section's element is not found in time, shows the step centred. "Recorrer la app" ("Tour the app"; Settings → General, the palette and Help in the app menu) launches only the tour. Repeat the whole tutorial from Settings → General or Help → Repeat the tutorial; its state is saved in `general.tutorial`.

### Changed

- The app is now called Aude: installer `Aude-<version>-x64-setup.exe`, program and shortcuts "Aude", settings in `%APPDATA%\Aude`, default study folder `Documents\Aude`. It installs as a separate app (own install folder and uninstall entry), so a build made under the previous name is not upgraded in place; on the first launch it moves its settings folder (and the downloaded dictation model) to the new name, never deletes anything, and does not move the study folders you chose.
- The installer no longer carries the Parakeet speech model: it drops from about 0.9 GB to about 230 MB. The dictation engine (about 18 MB) still ships in it; the model is downloaded when you ask (see *Preparar el dictado* above). `scripts/stt-fetch.mjs --engine` fetches only the engine, which is what packaging uses; without the flag it still fills `vendor/stt` for development.
- The tutor and the prober follow a communication policy with reference examples: the first sentence is the answer, length follows the content (a definition gets two or three sentences), and the medium follows the question (draw a mechanism, prose for a "why", an explorer for "how does it change with…", mermaid for parts or steps). Questions to the learner still go through the question cards only. The free conversation before «Empezar» ("Start") no longer asks for plain text. Function plots move from `visual` to `explore_function`.
- The first run no longer looks for `uv` or writes it into `rutas.json`, and the default KBOL is no longer `%USERPROFILE%\KBOL`.
- The pre-commit hook starts with `#!/bin/sh` and POSIX syntax: with `#!/bin/bash`, Git for Windows ran the WSL `bash.exe` when it was installed.
- The app works only with the public KBOL (`dpalazon-dev/KBOL` 0.13 or later, in English): commands (`validate`, `citations`, `integrity`, `di add`), record format, ID prefixes (`SRC`, `FACT`, `ROLE`, `SYN`), the `structure-v1` structure and the store metadata. Data written with the Spanish KBOL is migrated once with `scripts/conocimiento/migrar-a-kbol-publico.mjs`.
- The pre-commit hook no longer treats a tree with records KBOL omits (unrecognised format) as an empty base.
- Removing the plugin system: the startup migration deletes `plugins/`, `plugins-state.json` and the data of plugins in `core-plugin-data/*` except `estudio` (for example flashcard decks), per [ADR 0009](docs/adr/0009-sin-sistema-de-plugins-estudio-en-el-nucleo.md).
- Tutor recommendations ship switched off by default; turn them on in Settings.
- Tutor recommendations move to their own page in the sidebar; the tutor character, the spotlight, the notebook margin card and the chat side column are gone.
- Background agents (visual maker, PDF reader, researcher, demo builder, extraction, compaction) no longer stop at an implicit turn limit; they run until they finish or are cancelled. From LearnHarness 0.7.0.

### Fixed

Brought forward from LearnHarness (0.7.0 and `main` after it), for the Claude Code provider:

- A turn no longer fails with *ended the message without a stop reason* when the Claude CLI retries a stream that broke off mid-response; the app waits for the retried answer ([amosblomqvist/learnharness#423](https://github.com/amosblomqvist/learnharness/pull/423)).
- A Claude process parked waiting for tool results is handed off correctly between background-agent requests and closed when the agent ends.
- A late error from a Claude process that was already retired can no longer bring back its cancelled continuation.

### Security

- File access is denied by default: with no saved preferences the agent reads nothing, instead of the whole disk. A `restricted: false` saved earlier is kept, and Settings shows a persistent warning for it with a one-click "Limitar". What the agent can read is the folders in Settings plus the files and folders the learner attached to that conversation.
- Widening what the agent can read (a folder in Settings, a file or folder attached to a chat, turning the restriction off) needs a signed single-use token from a native gesture, minted by the main process (`electron/concesiones-ipc.cjs`): the native folder dialog, the file picker or a drop, or a native warning dialog (Cancel by default) that says the agent will read any file of the user except protected locations and that what it reads goes to the configured model provider. An HTTP request carrying the desktop header no longer suffices, because any renderer `fetch` carries it, and `PUT /api/settings/agent` refuses to widen in desktop mode. The preload exposes only gesture-backed functions and none that accepts a path as text; `getPathForFile` is no longer exposed. Narrowing (revoking, removing a folder, restricting) needs no token.
- Attached paths enter the draft only once their token is redeemed for the conversation; from the home or the new-session draft the tokens wait with the draft and are redeemed right after the chat is created, before the first message. A token that expired (30 minutes for attachments, 5 for the rest) or was already used stops the send with a notice asking to attach again. The attach menu lists "Archivos permitidos en esta conversación" with a "Quitar" button for each.
- In Settings (desktop) the folder row is an "Añadir carpeta…" button with the native dialog instead of a typed path, and turning the restriction off asks for the native confirmation. The browser-only mode keeps its documented trust model and the typed folder input; so does an external development server without a desktop secret.
- Single-file reads (`read`, learner images, the PDF reader) open the checked file's descriptor and compare it with the checked path before and after opening, so swapping a path component for a link between the check and the read is denied.
- The denylist adds `.pi`, `.config/gh`, `.gitconfig`, the Windows credential stores and the PowerShell history, and key-material names anywhere (`*.pem`, `*.key`, `*.p12`, `*.pfx`, `*.kdbx`, `id_rsa*`, `id_ed25519*`, `id_ecdsa*`), also inside granted folders.
- `/vendor/` answers CORS only to `GET`/`HEAD` of literal paths.
- Reading is not disclosing. The researcher's `web_fetch` and `web_fetch_pdf` open only URLs it saw outside the model's own text: in a `web_search` result of that job, in a link of a page it already fetched in that job, or in a message the learner wrote in the conversation. A URL that appears only in the question the tutor wrote is refused, and changing a query string makes a different URL. Redirects are followed by hand (5 hops at most, http(s) only, the address check at every hop). The reader-service fallback (`r.jina.ai`) only runs after that check.
- Once a file tool has returned a successful result in a conversation, the conversation is marked as holding private data and the tutor's `research` is refused until the learner allows it. The attach menu and the place of the refusal in the thread show "Investigación en internet bloqueada en esta conversación porque el tutor ha leído tus archivos · Permitir…"; "Permitir…" opens a native dialog (Cancel by default) that says research questions may include information from the conversation's files and go to the configured search provider and the sites consulted. The permission belongs to that conversation, is a signed single-use token minted by the main process, and "Quitar" revokes it with no token. Older conversations that already read files are marked too. The browser-only mode grants it with a plain request, under its documented trust model.
- Child processes get an environment allowlist per process type, never the server's whole `process.env` (`src/core/entorno-hijo.ts`, mirrored for the shell in `electron/entorno-hijo.cjs`): `git` and its pre-commit hook, `uv run kbol`, `uv sync`, `di add`, the dictation engine, `taskkill` and the browser helper each see only the base variables they need to start (plus proxies and certificates where they use the network). The provider API keys the server reflects into its environment, the desktop secret and anything named like a credential (including under a permitted `UV_*` prefix) reach none of them; a new variable in the server never reaches a child until it is added to a table on purpose.
- The browser helper that runs the demo pages (untrusted model-written code) no longer inherits the server's environment: it gets the base variables, the Linux display and session variables and `ELECTRON_*` except `ELECTRON_RUN_AS_NODE`, and no API key or desktop secret.
- Security decision log: every allow or deny of a file tool, of a URL of the researcher (provenance and each redirect hop), of `research` by the disclosure rule, and every grant token redeemed or rejected, every revocation and every refused widening in Settings writes one `[seguridad] {json}` line to the server output, which the shell forwards to `main.log` (also with the session log off, the default in the installed app). A line holds the decision, the reason and a labelled path (`~`, `<datos>`, `<externa>/name`) or only the host of a URL; never file contents, query strings or the absolute path of the machine.
- `main.log` passes every line through the redactor (provider keys, bearer tokens, `api_key=` pairs and personal paths), whether the session log is on or not; before, the shell and the server wrote their lines raw to the console and to the file. The redactor also replaces objects nested deeper than its limit instead of returning them untouched.
- Response and request bodies are read as streams with a size limit: a chunked body that declares no length can no longer fill memory before its size is checked. `web_fetch` and the `r.jina.ai` fallback stop at 5 MB, `web_fetch_pdf` at 25 MB during the download, and the dictation endpoint refuses an audio above its cap, without reading it when the length is declared; on going over, the stream is cancelled and the connection closed.
- `grep` runs a regular expression written by the model in a worker thread with a time limit of 2 seconds per file, so a pattern that backtracks exponentially (`(a+)+$`) fails with a message that suggests simplifying it or using `literal`, instead of blocking the whole server. `literal` searches are escaped and stay on the main thread.
- `git` and `uv` are always launched by absolute path, found on `PATH` ignoring the current directory and relative entries (on Windows a bare name is searched in the working directory first, which is a user folder), and the shell now sets `ESTUDIO_UV` and `ESTUDIO_GIT` also when the executable comes from `PATH`. A name without a path is never launched: the app says `uv` or `git` is missing instead.
- The sources of a research job (and the links of its card) now hold only URLs the researcher's `web_fetch` or `web_fetch_pdf` actually opened; a URL they refused for lacking provenance, such as one built with text from a private file, is no longer recorded. Found by the adversarial canary battery (`tests/adversarial-canarios.test.ts`).
- Developer tools exist only in development: the installed app has no "Toggle Developer Tools" menu entry, creates its windows with `devTools` disabled and cancels F12 and Ctrl/Cmd+Shift+I/J/C. The unpackaged development run is unchanged.

## [0.1.1] - 2026-11-23

### Changed

- The `estudio` plugin starts enabled on a fresh data folder, so a new install opens with the study features. Turning it off in Settings is remembered; the other core plugins still start disabled.
- Visible texts say HarnessAcademico instead of LearnHarness: connection notices, errors, the ChatGPT sign-in return page and the agent name sent to providers. The plugin compatibility error is in Spanish.

### Added

- Windows scripts: `scripts/windows/arrancar.ps1` opens the managed development window, and `scripts/windows/compilar.ps1` builds the installer in a separate worktree and, unless `-SoloCompilar` is given, installs it and warms up the first launch.
- Community files: code of conduct, citation file, pull request template and Dependabot configuration.

## [0.1.0] - 2026-11-23

First public release of HarnessAcademico, a modified version of LearnHarness 0.6.0 (`v0.6.0`, commit `a636647`). The detailed list of differences is in [docs/sistema-comun/divergencias.md](docs/sistema-comun/divergencias.md).

HarnessAcademico numbers its own releases from 0.1.0. Plugin compatibility still follows the LearnHarness plugin API: `package.json` declares `pluginHostVersion` (0.6.0), and that is the version a plugin's `minAppVersion` is checked against.

### Added

- **Study structure** (`estudio` plugin): spaces per subject, plans of units, each with a capability and an observable criterion. The tutor proposes plan changes and new units; they apply only when you confirm, and a change that no longer fits expires with its reason.
- **Learning cycle:** initial dump, capture from sources, block close with reconstruction and contrast, and a suggested next step per unit with a one-line reason.
- **Practice and review:** attempts with declared confidence, a frozen answer before the reference, contrast and self-assessment; spaced reviews from that evidence. The assessment loop and calibration are adapted from StudyHarness (MIT).
- **Home:** today's units, a calendar agenda of done and pending work, study rhythm, and quick actions under the chat box.
- **Library:** chunked PDF upload, page-by-page reader, notes with page locators linked to the unit you read from, passages sent to the tutor.
- **Notebooks:** a clean page with margin comments from the tutor, threads, a proactive mode with a daily cap, notebook purpose and ink colour, reader personas, offers (retrieval questions, knowledge-base facts, links) that apply only when accepted, Mermaid diagrams on request, and read-aloud with local Windows voices.
- **Knowledge base:** confirmed facts with citations stored as KBOL records in a local git repository; drafts wait in *Por decidir*.
- **Sidebar and navigation:** collapsible sections, *Por decidir* panel with a counter, groupable and filterable conversations, ⌘K/Ctrl+K palette for search and actions, keyboard navigation across the study screens.
- **Progress:** regulator trace, calibration, history per unit and a year of activity.
- **Appearance:** title font selector and a warm light theme, *Papel*.
- **Windows desktop build:** own identity (`HarnessAcademico`, `%APPDATA%\HarnessAcademico`), NSIS installer per user, data paths from `rutas.json`, a first-run dialog that creates the data folders, a data lock so only one copy opens the same data, and a *Preparando HarnessAcademico…* window when the first launch after installing is slow.
- **Learner identity:** the name used by the tutor and the knowledge base comes from the optional `nombre` key or the Windows user name.

### Changed

- The interface is in Spanish (Spain): chat, settings, dialogs, errors and tool cards.
- The tutor's contract: the learner produces, the tutor critiques. Conversations open with the unit and plan as context.
- KBOL is the only long-term memory; the inherited knowledge-graph extraction is off ([ADR 0006](docs/adr/0006-kbol-unica-memoria-y-extraccion-del-grafo-apagada.md)).
- Startup waits up to 120 seconds for the packaged server instead of 30.
- Dependencies brought forward from LearnHarness 0.7.0: Pi 1.5.2 (`pi-agent-core`, `pi-ai`) and Next 16.4.6, with the dependency cleanup that came with them.

### Removed

- Automatic updates and the update feed.
- The seven-tab study view of the first prototype, replaced by the study shell.

### Fixed

- Opening `/chat/<id>` directly no longer returns a 500 error.
- Learner actions saved during context compaction are preserved ([amosblomqvist/learnharness#518](https://github.com/amosblomqvist/learnharness/issues/518)).
- Production dependency advisories in the desktop and `estudio` lockfiles.

### Security

- Security fixes from LearnHarness 0.7.0: hardened desktop IPC, a restricted environment for spawned CLI providers, and stricter handling of ChatGPT credentials.

[0.6.0]: https://github.com/dpalazon-dev/AUDE/releases/tag/v0.6.0
[0.5.0]: https://github.com/dpalazon-dev/AUDE/releases/tag/v0.5.0
[0.4.0]: https://github.com/dpalazon-dev/AUDE/releases/tag/v0.4.0
[0.3.0]: https://github.com/dpalazon-dev/AUDE/releases/tag/v0.3.0
[0.1.1]: https://github.com/dpalazon-dev/AUDE/releases/tag/v0.1.1
[0.1.0]: https://github.com/dpalazon-dev/AUDE/releases/tag/v0.1.0
