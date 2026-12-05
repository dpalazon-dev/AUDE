# Getting started

> Aude note: this guide comes from LearnHarness and describes the shared model, file and dictation features. Install Aude and choose your data folder as described in [First run on Windows](first-run.md); its interface is in Spanish (**Settings** is *Ajustes*). For running from source, see [Development](development.md).

## Connect models

Open **Settings → Providers** and configure a connection:

- **Provider API keys:** use your own account and pay that provider's rates.
- **Subscription connections:** ChatGPT, GitHub Copilot, and Grok use their respective sign-in flows and account limits. They do not silently fall back to API-key billing.
- **[Claude Code](claude-code.md):** use a separately installed and authenticated CLI. Its own configuration controls routing and billing; this is not a subscription-only guarantee.
- **[Custom endpoint](custom-providers.md):** connect one OpenAI-compatible server, including a local model server. Aude does not install or download models.

Choose **Strong**, **Cheap**, and **Vision** models in Settings. There are no factory model selections. New sessions start with Strong; background roles use their assigned slots or role overrides. A model selected inside an existing session belongs to that session and does not change background-role choices.

Optional web search supports Tavily, Brave, Exa, Firecrawl, and hosted Ollama search; configure a key for the engine you want to use. Research can still fetch known URLs without a search key.

## Start a session

Choose **Teach** and describe what you want to understand. The agent probes your starting point, presents a plan, and teaches through explanations and checks. Reply naturally to accept or revise the plan.

Use the thinking fields to explain your reasoning, uncertainty, or reaction—not only your selected answer. You can type or dictate. Your confidence is self-reported, not an independent assessment.

Choose **Practice** for problems rather than a lesson. Start from selected graph material or describe material directly. Submit your thinking as you work; the model's committed solution is revealed when the problem concludes. Use **Next problem** when ready to continue.

Sessions are saved locally, including earlier messages when context is compacted. The [keyboard guide](keyboard.md) covers submission, focus, question controls, and cancellation.

## Dictation

Dictation runs on your computer. It needs no API key, account or online service, and the audio never leaves the machine. The speech engine (whisper.cpp) ships inside the Aude installer. The speech model (NVIDIA Parakeet TDT 0.6B v3, about 670 MB) does not: the app downloads it once, only when you ask. Parakeet is multilingual and recognises the language by itself.

**First use: prepare dictation.** Press the microphone (or Ctrl+D) with no model yet and, instead of recording, the app offers **Preparar el dictado (≈670 MB)**. The same button is in *Ajustes → General* (row *Dictado por voz*) and in the tutorial, as an optional step. The download shows progress, can be cancelled and resumed, and is checked against a fixed SHA-256 before use. It is stored in `%LOCALAPPDATA%\Aude\dictado\parakeet-tdt-0.6b-v3-q8_0`, outside your data folders, and fetched from a pinned revision of [ggml-org/parakeet-GGUF](https://huggingface.co/ggml-org/parakeet-GGUF) on Hugging Face. That is the only thing downloaded: your audio never leaves the machine. You can delete that folder at any time; the app then offers the download again.

1. Click the microphone, or press **Mod+D** (Ctrl+D on Windows), to start recording. In a notebook, the microphone is in the page header and the text goes where your cursor is.
2. Speak. While you record you see only a level meter; the text appears after you stop, because the whole recording is transcribed at once.
3. Click the microphone again, or press **Mod+D**, to stop; the transcript is inserted into the field you were using. Review the text before sending. **Esc cancellation discards the pending recording**; stop normally to keep it.

A recording is limited to ten minutes. In a development checkout, `node scripts/stt-fetch.mjs` fills `vendor/stt` with the engine and the model; a model there is used instead of the downloaded one. If the engine itself is missing, the app says that it is not installed.

## Use local files in a session

In the desktop app, use the paperclip's **Files** or **Folder** choice, or drag files/folders into the content area, to insert their local paths. Files supports any file type and multiple selections; Folder attaches one directory path, including an empty folder, without expanding or reading its contents. Newly picked or dropped known folders get a trailing directory separator so their Folder icon survives saved messages and reloads; files stay unchanged. Older unmarked paths are not retrospectively classified. The agent can then locate/read supported content on the machine running Aude under the existing file-access guards; attaching a path does not grant permissions. This is **not an upload**: originals stay where they are. Ordinary browsers cannot expose these local paths through the picker or drag-and-drop; you can paste a full path instead.

The teacher can show a local raster image or request an annotated visual based on it. Displayed/annotated pictures are saved as session-owned snapshots, so those saved results no longer depend on the original file. This does not snapshot every file attachment. Offline regression tests cover snapshot/payload behavior, not the quality of model-generated annotations.

File tools are read-only but have broad filesystem access under the server's user; they are not confined to a selected folder. The sensitive-path guard blocks known credential/private locations, not all sensitive content. Review what you make available: file content read by an agent may be sent to its configured model provider. See [file-access boundaries](architecture.md#file-access-and-external-services).

## Extract into the graph

For lessons, attach material to a session instead. Use the graph's **Extract files… → Files** or **Folder** picker for Markdown, plain text, or PDFs. This is a separate import flow, not the session's path attachments. Extract files accepts `.txt`, `.md`, `.markdown`, `.rst`, `.org`, `.adoc`, `.tex` and `.pdf` (any letter case); other extensions are turned away with a short message. Each supported file is uploaded for processing; folders organize imported sources.

- Files are limited to **25 MiB each**. Imports queue independently, with up to three files in flight.
- Within the accepted extensions, PDFs are recognized by their `%PDF-` header and converted locally, without OCR. Image-only pages are skipped and counted; scanner text can be inaccurate. Check the import's notices.
- Other files are read as UTF-8. A zero byte in the first 8 KiB causes rejection before source registration or model calls. This catches many binary files renamed to `.txt`, but is not complete binary detection; UTF-16 text is not decoded correctly and is often rejected. Save text as UTF-8.
- Imported text then goes through model-based proposition/chain extraction. Local PDF conversion does not make the whole import offline.
- Completed chunks survive later failures. Retry is explicit and reprocesses the file; unchanged content is not automatically skipped. The file queue does not survive a page reload.

The graph stores propositions and reasoning chains with source provenance, **not mastery scores**. A proposition's presence is not proof that you understood or retained it. Automatic session extraction can be disabled independently of graph rendering.

## Data, privacy, and usage

Chats, graph records, settings, and credentials live on your machine. Aude has no fixed data location: on first run (Windows x64, the only released platform) it asks where to keep three folders, by default under `Documentos\Aude`, and records them in `%APPDATA%\Aude\utas.json`:

| Folder | Contents |
| --- | --- |
| `datos` | Chats, graph records, jobs and settings (the learning data). |
| `conocimiento` | Your knowledge base. |
| `almacen` | The PDFs you import. |

See [First run on Windows](first-run.md#where-things-are) for the rest of the paths. API-key files live in `%APPDATA%\Aude` (`auth.json`), not inside your data folders. They are plaintext with restrictive file permissions, not an encrypted vault. Keep complete profiles private; do not share credential files or raw debug captures in bug reports.

**Local storage does not mean local-only processing.** Configured models, subscription/CLI services and web research can receive content; dictation does not, because it runs locally. A local custom model is a separate setup choice, not an offline guarantee for other enabled services.

Click the context/cost row beneath the composer for Session stats. Dollar figures estimate known API costs; subscription, CLI, and custom-endpoint usage are not treated as free. See [context, caching, and costs](compaction-accounting.md) for the details.

Aude checks for a newer published release when it starts and every 6 hours, downloads it in the background and installs it when you close the app (see [Updates](first-run.md#updates); you can turn it off in Settings → General). Installing a release over the current one also works. Report problems through [GitHub Issues](https://github.com/dpalazon-dev/AUDE/issues), with reproduction steps and the app/OS version rather than private learning records or keys.
