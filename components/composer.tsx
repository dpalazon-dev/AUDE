"use client";

import { useCallback, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { ArrowRightIcon, ArrowUpIcon, SquareIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { PathInput } from "@/components/path-input";
import { AttachFilesButton } from "@/components/attach-files-button";
import { useOptionalInteractionLayers } from "./interaction-layers";
import { isInteractionScopeEligible } from "./interaction-scope";
import { PanelDibujo } from "./dibujar/lienzo";
import { DictationButton, DictationNotice, type Dictation } from "@/components/dictation";
import type { Dibujo } from "./dibujar/use-dibujo";

/**
 * The chat composer — content row ONLY (the persistent rounded shell lives in
 * the chat view's overlay, so the shell can later morph chat → question
 * without remounting).
 *
 * One pill, one row (rediseño del chat, 16-dic-2026): «+» (attach, with its
 * menu), the text, the quiet model label (`modelo`), the mic icon and Send.
 * Nothing else is on view: tokens and cost live under «Mostrar detalles
 * técnicos»; dictation notices appear above the pill only when there is one.
 */
/** What one Enter press does, in precedence order: stop a busy stream,
 *  otherwise send the message, otherwise — practice sessions only — fire
 *  the next-problem signal while the between-problems pause is live
 *  (owner round 16: Enter on an EMPTY composer is the go-ahead; typing
 *  anything makes Enter a send again). Pure so the static-render harness
 *  can pin the decision (key events can't be simulated in
 *  renderToStaticMarkup). */
export function enterAction(state: {
	busy: boolean;
	canSend: boolean;
	/** The between-problems pause is live: practice session, nothing
	 *  active, no turn/compaction in flight (the caller's fold). */
	nextProblem?: boolean;
}): "stop" | "send" | "next" | "none" {
	// Composer steering (owner arc 2026-10-03): while a turn runs, typed
	// text makes Enter a STEER (the queue-and-redirect send); Enter with
	// an empty composer stays the stop shortcut. The button itself keeps
	// the square — Stop stays one click away at all times.
	if (state.busy) return state.canSend ? "send" : "stop";
	if (state.canSend) return "send";
	if (state.nextProblem) return "next";
	return "none";
}

/**
 * Session composer with local keystroke state. The owning Chat keeps the
 * current draft in a ref for send/dictation, so typing doesn't rerender the
 * transcript; revision signals explicit parent-driven draft resets.
 */
export function ChatSessionComposer({
	busy,
	value,
	revision,
	onChange,
	onSend,
	onStop,
	sendAllowed,
	dictationActive,
	autoFocus,
	inputRef,
	onEscape,
	placeholder,
	nextProblem,
	onNext,
	pendingInput = false,
	dibujo,
	dictation,
	modelo,
}: {
	busy: boolean;
	value: string;
	revision: number;
	onChange: (value: string) => void;
	onSend: () => void;
	onStop: () => void;
	sendAllowed: boolean;
	dictationActive: boolean;
	autoFocus?: boolean;
	inputRef?: React.RefObject<HTMLDivElement | null>;
	onEscape?: () => void;
	placeholder?: string;
	nextProblem?: boolean;
	onNext?: () => void;
	pendingInput?: boolean;
	/** El lienzo «Dibujar»: su PNG se adjunta como imagen del siguiente mensaje. */
	dibujo?: Dibujo;
	dictation?: Dictation;
	/** The model and level label (a `ModelControl`), between the text and the mic. */
	modelo?: ReactNode;
}) {
	const [draft, setDraft] = useState(value);
	useLayoutEffect(() => { setDraft(value); }, [revision, value]);
	const canSend = sendAllowed && (draft.trim().length > 0 || dictationActive || pendingInput);
	const applyDraft = useCallback((next: string) => {
		setDraft(next);
		onChange(next);
	}, [onChange]);

	return (
		<Composer
			busy={busy}
			value={draft}
			onChange={applyDraft}
			onSend={onSend}
			onStop={onStop}
			canSend={canSend}
			autoFocus={autoFocus}
			inputRef={inputRef}
			onEscape={onEscape}
			placeholder={placeholder}
			nextProblem={nextProblem}
			onNext={onNext}
			dibujo={dibujo}
			dictation={dictation}
			modelo={modelo}
		/>
	);
}

export function Composer({
	busy,
	value,
	onChange,
	onSend,
	onStop,
	canSend,
	autoFocus,
	inputRef,
	onEscape,
	placeholder = "Pregunta, responde o reconduce la lección…",
	nextProblem = false,
	onNext,
	defaultDropTarget = true,
	fileInsertion = true,
	dibujo,
	dictation,
	modelo,
}: {
	busy: boolean;
	value: string;
	onChange: (v: string) => void;
	onSend: () => void;
	onStop: () => void;
	canSend: boolean;
	autoFocus?: boolean;
	/** The page's handle to the textarea — the dictation-end focus (owner,
	 *  2026-10-01): a run ending hands the cursor to the bare composer. */
	inputRef?: React.RefObject<HTMLDivElement | null>;
	/** Escape while a dictation runs stops it (STT wave, 2026-09-17). No-op
	 *  when absent — Esc otherwise means nothing in the composer. */
	onEscape?: () => void;
	/** The textarea's placeholder (owner refinement round, 2026-09-24):
	 *  active sessions read "Ask, answer, or steer the lesson…"; the fresh
	 *  new-session page asks the graph view's opening question instead. */
	placeholder?: string;
	/** The practice pause is live (owner round 16): Enter on the empty
	 *  composer fires the next-problem signal instead of doing nothing —
	 *  the keyboard-first move-on. */
	nextProblem?: boolean;
	/** The signal's dispatcher (send({type:"next"})) — the chip and the
	 *  empty-Enter share it. */
	onNext?: () => void;
	/** Composers that must not take dropped files opt out without changing core defaults. */
	defaultDropTarget?: boolean;
	fileInsertion?: boolean;
	dibujo?: Dibujo;
	/** The mic icon, and above the pill what a run that ended with no text has to say. */
	dictation?: Dictation;
	/** The model and level label (a `ModelControl`), between the text and the mic. */
	modelo?: ReactNode;
}) {
	const controller = useOptionalInteractionLayers();
	const act = () => {
		const action = enterAction({ busy, canSend, nextProblem });
		if (action === "stop") onStop();
		else if (action === "send") onSend();
		else if (action === "next") onNext?.();
	};
	const ownInputRef = useRef<HTMLDivElement>(null);
	const editorRef = inputRef ?? ownInputRef;
	return (
		<>
		{dibujo?.abierto && <div className="p-1.5 pb-0"><PanelDibujo dibujo={dibujo} /></div>}
		{dictation && <DictationNotice dictation={dictation} />}
		<div className="@container">
		<form
			data-testid="composer"
			// En una columna estrecha el texto toma su propia fila y los controles quedan debajo: nunca se aplasta.
			className="flex flex-wrap items-end gap-1 p-1.5 @lg:flex-nowrap"
			onSubmit={(e) => {
				e.preventDefault();
				act();
			}}
		>
			<AttachFilesButton
				editorRef={editorRef}
				extras={dibujo ? [{ label: "Dibujar", onSelect: dibujo.alternar }] : []}
				marca={Boolean(dibujo?.tiene && !dibujo.abierto)}
			/>
			<PathInput
				ref={editorRef}
				value={value}
				onValueChange={onChange}
				defaultDropTarget={defaultDropTarget}
				fileInsertion={fileInsertion}
				onKeyDown={(e) => {
					if (!isInteractionScopeEligible(e.currentTarget, controller)) return;
					// Esc ends dictation before anything else Esc might someday mean
					// here (the dictate decisions: click-again or Esc to stop).
					// stopPropagation claims the Esc (keyboard wave A): the
					// window-level chain must not also abort a turn under us.
					if (e.key === "Escape" && onEscape) {
						controller?.claimEscape(e);
						e.preventDefault();
						e.stopPropagation();
						onEscape();
						return;
					}
					// Chat convention: Enter sends, Shift+Enter is a newline.
					// ⌘/Ctrl+Enter also sends — the universal submit shortcut
					// across every input in the app (thinking field, answers).
					if (e.key === "Enter" && (e.metaKey || e.ctrlKey || !e.shiftKey)) {
						e.preventDefault();
						act();
					}
				}}
				placeholder={placeholder}
				autoFocus={autoFocus}
				className="field-sizing-content lh-input order-first max-h-48 min-h-9 min-w-0 basis-full resize-none bg-transparent px-2.5 py-[0.5625rem] outline-none placeholder:text-muted-foreground @lg:order-none @lg:basis-0 @lg:flex-1 @lg:px-1.5"
			/>
			<div className="ml-auto flex h-9 min-w-0 items-center @lg:ml-0">{modelo}</div>
			{dictation && <DictationButton dictation={dictation} />}
			{/* The button follows the text (owner report 2026-10-03): while
				 a turn runs WITH text typed it stays the SEND affordance
				 (click = steer — steering must be clickable, not Enter-only);
				 only an empty composer morphs it to Stop. ESC keeps its
				 confirm-popup abort in every state, so stop is never
				 unreachable. No tooltip — the ↵ glyph is the affordance
				 (owner, subtlety round 2026-09-25).

				 THE NEXT MORPH (owner round 16 refinement, 2026-10-06): an
				 empty composer in the practice pause morphs the button into
				 a wide green NEXT PROBLEM — the affordance IS the button
				 (click and Enter share one lane), and typing anything
				 returns the regular send. The green is the app's correct-
				 answer register (answered-card's success token). */}
				{nextProblem && !busy && !canSend ? (
					<button
						type="submit"
						data-testid="next-problem-button"
						aria-label="Siguiente problema"
						className="flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-full bg-success px-4 font-ui rotulo text-background transition-colors hover:bg-success/85"
					>
						Siguiente problema
						<ArrowRightIcon className="size-4" />
					</button>
				) : (
					<button
						type="submit"
						aria-label={busy && !canSend ? "Detener" : "Enviar"}
						disabled={!busy && !canSend}
						className={cn(
							// Aude (estilo assistant-ui): botón circular.
							"flex size-9 shrink-0 items-center justify-center rounded-full transition-colors",
							busy && !canSend
								? "bg-secondary text-foreground hover:bg-accent"
								: "bg-primary text-primary-foreground hover:opacity-90 disabled:opacity-40",
						)}
					>
						{busy && !canSend ? <SquareIcon className="size-4" /> : <ArrowUpIcon className="size-4" />}
					</button>
				)}
		</form>
		</div>
		</>
	);
}
