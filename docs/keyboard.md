# Keyboard shortcuts

**Mod** means ⌘ on macOS and Ctrl on Windows/Linux; the dispatcher accepts
either modifier on every platform. Press **?** outside a text field for the
in-app cheat sheet. See [Getting started](getting-started.md) for setup.

## Default key map

| Action | Binding |
|---|---|
| Toggle dictation | Mod+D |
| Open settings | Mod+, |
| Model selector | Mod+K |
| Cycle thinking level | Shift+Tab |
| Toggle sessions sidebar | Mod+B |
| Search sessions | Mod+Shift+F |
| Graph view | Mod+G |
| New session | Mod+N |
| Rename current session | F2 |
| Toggle all your thinking in the session | Mod+T |
| Find in session / search graph or chains view | Mod+F |
| Previous / next message in the session | Alt+↑ / Alt+↓ |
| Shortcut cheat sheet | ? |

Surface-specific actions require their surface to be mounted. Bare shortcuts
such as **?** and **F2** do not fire while typing; modifier shortcuts still do.

**Settings → Keyboard** displays the registry and offers Rebind, per-action
Reset, and Reset all controls. Overrides are stored on this device in
localStorage (`lh:keymap`), not in the learning-data settings file. Contextual
question keys are shown as **Fixed — part of this screen**, not rebindable.
Tab and Esc also have dedicated handling outside ordinary registry dispatch.

## Keyboard layouts

Shortcut matching and Settings rebinding use the same normalization. With
**Ctrl, ⌘, or Alt/Option** held, a single non-ASCII character falls back to its
physical **A–Z or comma** key position when the event supplies that code. For
example, Russian Ctrl+`л` at `KeyK` matches **Mod+K**, and ⌘+`б` at `Comma`
matches **Mod+,**. This also covers non-ASCII characters produced by Alt/Option,
such as Option+K reporting `˚` at `KeyK` and normalizing to `alt+k`.

ASCII characters still follow the reported character, not the physical position:
an AZERTY event reporting `q` at `KeyA` stays `mod+q`. Bare typing is unchanged.
Other physical codes and named keys (including dead keys) keep their existing
handling; this is not a guarantee for every OS/IME or layout-specific key.

## Focus and Esc

- **Tab** does not use the browser's normal focus traversal. On composer-bearing
  pages it cycles the live text fields forward, wrapping to the first. In a
  session the order is the fields of the pending question or problem surface → composer, including only fields
  currently mounted. From elsewhere it enters the first field.
- **Shift+Tab** cycles the model's thinking level, including while typing; it is
  not backward focus traversal. Connection dialogs can own their own Tab trap.
- **Esc** acts on the active field or topmost surfaced layer first: for example,
  leave a field, dismiss a menu/dialog, or close Find. Handlers claim the event
  so one Esc does not also act on lower layers. With no layer claiming it, the
  fallback closes the cheat sheet or cancels dictation (discarding its pending
  transcript) before reaching the chat's confirmation to dismiss a pending
  question/problem or abort a running turn. Confirmed turn abort signals the
  server, including for background turns; it also detaches any local stream.

To keep dictated text, stop dictation with **Mod+D** / Stop rather than the
fallback Esc cancellation.

## Enter and submission

- In the **chat composer**, **question answer/thinking fields**, and **practice
  attempt field**, **Enter submits**; **Shift+Enter** inserts a newline;
  **Mod+Enter** also submits. A question still needs an answer, and practice
  needs nonempty thinking or a drawing. Submission is disabled during compaction (the question and problem surfaces say so in place of the key hint).
- The composer's action follows its state: send text (or steer a running turn),
  Stop when busy with no sendable text, or **Next problem** when empty in the
  practice pause.
- Plain **Enter outside a typing surface** also submits the active question or
  practice response when valid, or advances from the practice pause. A
  pointer-clicked transcript button does not steal this submit. Keyboard-focused
  buttons and buttons in open menus/dialogs retain native Enter activation.
- When a pending check is closed, **Enter** opens it rather than submitting a
  hidden answer (see the transcript sections below).
- The single-line **Other…** answer submits on Enter, including Shift+Enter.
- Search/menu fields own their Enter; Find navigation never submits an answer.

## Pregunta in the transcript (A2UI `quiz`, `probe`, `ask_user_question`)

A pending question is painted in the transcript, not in the dock, and only the question
that is waiting for an answer listens:

- **1**–**9** pick the numbered option (they toggle options in a multi-select question).
- `quiz` and `probe` take two steps. **Enter** freezes the choice (the picked option stays
  highlighted, the rest dim) and asks "¿Qué seguridad tienes?"; **1**–**6** then set the
  confidence (0, 30, 50, 70, 90, 100 %) and send in one go. There is no default
  confidence. **Esc** or **Backspace** go back to step 1. **0** answers "No lo sé" at
  either step and sends no confidence.
- `ask_user_question` has no confidence and no "No lo sé": **Enter** sends. "Otra…" is the
  last numbered row (the next digit; unnumbered with more than 8 options, reach it by
  click or Tab); choosing it focuses its inline field. With no options there is only a
  text field, focused on arrival (**Enter** sends, **Shift+Enter** is a new line).
- **R** opens the optional reasoning field; in it, **Enter** does what it does outside
  (step 2 in `quiz`/`probe`, send in `ask_user_question`), **Shift+Enter** is a new line
  and **Esc** only leaves the field, keeping the text and the picked row.
- **Esc** outside a field discards the question (same effect as the abort dialog).
- A teach-phase check arrives as one line, "Comprobar lo entendido" (**Enter** or click
  opens it; it never folds again). A prediction never folds. The line also carries
  "Razonar" (**R**): it opens the reasoning field without opening the check, to think while
  reading; **Enter** in that field opens the check, and what was typed is already the
  question's reasoning.
- A pending question whose surface cannot be painted is not left invisible: the transcript
  shows its statement as plain text with "Descartar".
- Old conversations: answered `quiz`/`probe`/`ask_user_question` calls saved before A2UI are
  read as resolved `Pregunta` lines (the saved record is never rewritten); an old unanswered
  one is shown pending and answered like a new one. Dismissals keep the old card.
- The keys never act while a text field, an open dialog or menu, an IME composition or an
  Alt/Ctrl/⌘ combination owns the keyboard. Everything also works with the mouse.

## Explicacion in the transcript (A2UI `explain`, `recall`)

The tools that ask the learner to write in his own words are painted in the transcript too (there is no question dock
any more; while one waits, the dock shows a single status line). Only the question that is waiting listens:

- A text field, focused on arrival (it never takes the focus from another field). **Enter** sends
  (**Ctrl/⌘+Enter** too), **Shift+Enter** is a new line, **Esc** leaves the field (or cancels an active
  dictation first). Dictated speech lands in the field.
- No options, no confidence and no "No lo sé": the written answer is the reasoning. Nothing is graded on the client:
  on sending, the transcript line shows what was answered, and unfolded it shows the answer, the tutor's committed
  answer and the reasoning; the tutor's assessment is its next reply.
- **Esc** outside the field discards the question (same effect as the abort dialog); so does "Descartar".
- A teach-phase check arrives as one line, "Comprobar lo entendido" (**Enter** or click opens it), with "Razonar"
  (**R**) to think while reading; what was typed travels as the reading-thinking channel
  (`thinkingWhileReading`). A prediction never folds.
- Old conversations: answered `explain`/`recall` calls saved before A2UI are read as resolved `Explicacion` lines (the
  saved record is never rewritten); an old unanswered one shows "sin respuesta" once the conversation moved on.

## Problema in the transcript (A2UI `problem`)

A practice problem is painted in the transcript, not in a dock (while one is active, the dock shows a single status
line and the composer stays replaced). The attempt field is drawn once, at the end of the thread, and keeps its draft and
focus while the tutor answers with hints; nothing is drawn at the call's place until the problem ends:

- A text field, focused on arrival. **Enter** sends the attempt (**Ctrl/⌘+Enter** too), **Shift+Enter** is a new line,
  **Esc** leaves the field (or cancels an active dictation first). **Enter** outside a field sends, or focuses the
  field when it is empty. Dictated speech lands in the field. Each attempt starts a turn; the field empties when the
  server accepts it and keeps what was typed if it does not.
- The field is the same rich editor as the composer: **Cite** (selecting tutor text) and inserted/dropped file paths land in it, and it is part of the **Tab** cycle. So are the answer fields of `Pregunta` ("Otra…", "Razonar") and `Explicacion`.
- **Dibujar** (**Mod+Shift+D**) sits in the same row: its PNG travels as an image of the attempt, alone or with text.
- **Esc** outside the field abandons the problem (the abort dialog); so does "Descartar". The solution never shows
  while the problem is active.
- Ended, it folds to one line, "Problema · resuelto" (or with hints, moved on, surrendered, dismissed), that unfolds
  to the statement and the attempts; the conclusion card (solution and verdict) stays as the transcript's trace. The
  server saves the resolved surface in the `conclude` result's details; older conversations derive it from the
  transcript (the saved record is never rewritten).

## Chains view

- **Mod+F** focuses the chains search while the view is open, rather than the
  graph search underneath it. **↓** from that field enters the first result;
  the other arrows retain their text-editing meaning there.
- **↑/↓** move between siblings in the current layer, skipping expanded
  descendants and stopping at either end without wrapping.
- **→** expands the highlighted row and enters its first child: folders →
  sources → chains → propositions. A leaf stays where it is.
- **←** returns to the parent and collapses that parent's contents. At the top
  level, it collapses the highlighted row if open.
- **Space** toggles the highlighted row's checkbox, where available. Ordinary
  browsing selects whole sources/folders; practice's Pick nodes also offers
  chain/proposition checkboxes. Text inputs retain normal Space behavior.
- Clicking blank space below the tree clears row focus/highlighting, not checked
  items. Creating a folder clears any search and focuses the new folder.
- The whole active row is highlighted and scrolled into view. This focus is
  separate from checkbox selection; navigation does not select graph nodes.
  Clicking a row establishes the navigation position. Rename inputs keep their
  normal text-editing arrow keys; foreground menus/dialogs take priority.

## Message navigation

In a session, **Alt+↑ / Alt+↓** (also the ↑ ↓ buttons on the transcript's
right edge) move to the previous or next message: the learner's messages and
the tutor's replies, not context cards or dividers. The target's start lands
near the top of the view. From the middle of a long reply, Alt+↑ goes to that
reply's own start. Both keys fire while typing and are claimed so the field's
caret does not move too; they do nothing under a dialog.

## Search and menus

- **Sessions search (Mod+Shift+F):** opens the sidebar if needed and focuses its
  search field. **↑/↓** walk the filtered sessions with wrap; **Enter** opens the
  walked row, or the first match if none was walked, then leaves the field.
  **Esc** leaves the field without clearing the query.
- **Model search menus:** focus stays in search. **↑/↓** walk filtered results
  without wrap; the first ↓ starts at the first result, the first ↑ at the last.
  **Enter** picks the walked result or the first result. Editing the query resets
  the walk. Menus without a search field instead move button focus with wrapping
  **↑/↓**, support **Home/End**, and use native **Enter** activation.
- **Find (Mod+F):** in the graph, focuses node search; with the chains view
  open, focuses that view's search instead. In a session, opens a
  literal, case-insensitive search of displayed session text, including offscreen
  scroll content but excluding hidden/collapsed content, draft fields, and embedded
  documents. **Enter / Shift+Enter** in the Find field move to the next/previous
  match with wrap. **Esc** closes Find, clears highlights, and restores prior
  focus. Reopening retains the query and reading position within that session;
  changing sessions resets Find. A foreground menu/dialog takes priority.

## Maintainer entry points

The [registry](../src/core/keyboard.ts) defines defaults/persistence; the
[window dispatcher](../components/keyboard-shortcuts.tsx) handles global actions.
Contextual behavior lives with its surface: the question and problem surfaces, composer,
menus, Find, and [chains navigation](../components/chain-navigation.ts).
