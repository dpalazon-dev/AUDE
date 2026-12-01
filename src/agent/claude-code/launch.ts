import { execFile, spawn } from "node:child_process";
import { tmpdir } from "node:os";
import { externalCliEnv } from "../../core/auth-env.ts";
import { getClaudeBinary } from "./binary.ts";
import { inspectClaudeInstallation, readClaudeVersion, type ReadClaudeVersion } from "./installation.ts";
import type { RunClaude } from "./stream.ts";

export class ClaudeLaunchError extends Error {}

/** True when the CLI accepts `--thinking-display`. The flag is hidden from
 *  `--help`, so its presence is probed, not assumed from the minimum version. */
export type ProbeThinkingDisplay = (binary: string) => Promise<boolean>;

const THINKING_DISPLAY = "--thinking-display";
const PROBE_OPTION = "--lh-option-probe";

/** No model call and no auth: the CLI rejects the FIRST unknown option it meets,
 *  so naming the probe option (not the flag) means the flag is known. Any other
 *  outcome (timeout, unexpected output) counts as unsupported: a turn without
 *  reasoning text beats a turn that cannot start. */
export const probeThinkingDisplay: ProbeThinkingDisplay = (binary) => new Promise((resolve) => {
	execFile(binary, [THINKING_DISPLAY, "summarized", PROBE_OPTION], {
		cwd: tmpdir(), env: externalCliEnv(), windowsHide: true,
		timeout: 5_000, killSignal: "SIGKILL", maxBuffer: 4_096,
	}, (_error, stdout, stderr) => resolve(`${stdout}${stderr}`.includes(PROBE_OPTION)));
});

function withoutThinkingDisplay(args: string[]): string[] {
	const at = args.indexOf(THINKING_DISPLAY);
	return at === -1 ? args : [...args.slice(0, at), ...args.slice(at + 2)];
}

/** Injectable seams keep all verification offline; production uses the installed CLI. */
export function createClaudeLauncher({
	findBinary = getClaudeBinary,
	readVersion = readClaudeVersion,
	spawnProcess = spawn,
	probeThinking = probeThinkingDisplay,
}: {
	findBinary?: () => string | null;
	readVersion?: ReadClaudeVersion;
	spawnProcess?: typeof spawn;
	probeThinking?: ProbeThinkingDisplay;
} = {}): RunClaude {
	// One probe per installed binary and version: an update re-probes.
	const thinkingSupport = new Map<string, Promise<boolean>>();
	return async (args, options) => {
		if (options.signal?.aborted) throw new ClaudeLaunchError("Request was aborted");
		const binary = findBinary();
		if (!binary) return null;
		const status = await inspectClaudeInstallation(() => binary, readVersion);
		if (status.state === "update-required") {
			throw new ClaudeLaunchError(`Claude Code ${status.version} requires an update. HarnessAcademico requires at least ${status.minimumVersion}; update Claude Code outside HarnessAcademico.`);
		}
		if (status.state !== "meets-minimum") {
			throw new ClaudeLaunchError("Claude Code's version could not be checked. Check your installation outside HarnessAcademico and try again.");
		}
		let launchArgs = args;
		if (args.includes(THINKING_DISPLAY)) {
			const key = `${binary}@${status.version}`;
			let supported = thinkingSupport.get(key);
			if (!supported) { supported = probeThinking(binary); thinkingSupport.set(key, supported); }
			if (!(await supported)) launchArgs = withoutThinkingDisplay(args);
		}
		if (options.signal?.aborted) throw new ClaudeLaunchError("Request was aborted");
		return spawnProcess(binary, launchArgs, { cwd: options.cwd, env: options.env, stdio: "pipe" });
	};
}
