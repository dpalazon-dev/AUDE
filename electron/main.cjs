/**
 * LearnHarness — the Electron shell (wrapper milestone, 2026-09-17).
 *
 * What this process is and is not:
 *   IS:  a thin launcher + security guard around the app's real server —
 *        `next build`'s standalone server.js (Next 16), spawned as a child
 *        on 127.0.0.1 with the BYOK auth file and the LH_DATA_DIR seam.
 *   NOT: a host for any app logic. Everything — teacher turns, extraction,
 *        the graph — runs in the Next server, unchanged.
 *
 * Pattern (fact-checked 2026-09-17 against current Electron 44 / Next 16
 * docs — see .memory release-strategy + electron-wrapper notes):
 *   - spawn via process.execPath + ELECTRON_RUN_AS_NODE=1 (Electron's
 *     bundled Node 24; the runAsNode fuse must stay enabled);
 *   - the server dir ships UNPACKED via extraResources (asar archives are
 *     read-only and native .node/dylib can't dlopen from one);
 *   - all mutable state under userData (never inside the .app bundle —
 *     translocated apps are read-only);
 *   - keys ride the child's ENV, never argv; auth.json (BYOK) is a flat
 *     {VAR: value} JSON map, plaintext, mode 0600 — server-managed since
 *     the auth-keys wave (2026-09-19): the child reads/writes it DIRECTLY
 *     (LH_AUTH_FILE below) and reflects values into its own env. The old
 *     spawn-time env injection retired with that wave — a copy made here
 *     would shadow every settings-page key change until restart.
 */

const { app, BrowserWindow, Menu, ipcMain, nativeTheme, session, shell, dialog } = require("electron");
const { pickAttachmentPath } = require("./attachment-picker.cjs");
const concesionesIpc = require("./concesiones-ipc.cjs");
const { createChatGPT, fileStore } = require("./chatgpt.cjs");
const { attachChatGPTChild, trustedSender, chatGPTControl } = require("./chatgpt-ipc.cjs");
const { createSubscriptions, loadSubscriptionSDK } = require("./subscriptions.cjs");
const { attachSubscriptionChild, subscriptionControl } = require("./subscription-ipc.cjs");
const { desktopAPIHeaders } = require("./desktop-api.cjs");
const subframes = require("./subframes.cjs");
const { openWebSubscriptionBrowser } = require("./web-subscription-browser.cjs");
const { resolverRutas } = require("./rutas.cjs");
const { tomarCerrojo } = require("./cerrojo.cjs");
const registroSesion = require("./registro.cjs");
const { createHash, randomBytes } = require("node:crypto");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const net = require("node:net");
const path = require("node:path");

// Mirrors SIDEBAR_AUTOCLOSE in components/sidebar.tsx — keep in sync (the
// renderer owns the number; this is the IPC widen target).
const SIDEBAR_AUTOCLOSE = 928;

// Own identity (Aude): the packaged app and the dev shell use
// %APPDATA%\Aude and \Aude-dev and never share a profile (or an updater feed) with the
// original LearnHarness.
const PRODUCT_NAME = "Aude";
const DISPLAY_NAME = PRODUCT_NAME;

// APP NAME → userData (owner, 2026-10-10): the Application Support dir is
// exactly the product name in dev AND packaged. Packaged Electron would
// otherwise derive it from package.json "name" (lowercase "harnessacademico"),
// and productName metadata alone doesn't reach app.name.
// Main.log: every line goes through the redactor (secrets and personal paths) before it leaves (H12). It is built on the
// first log() with the home, userData and app paths and refreshed in main() once the data, knowledge, store and uv paths
// are known; it exists even when the session log is off, which is the default in the installed app. If it cannot be
// built, only secrets are hidden. Declared HERE, before the boot block below, because that block calls main() (and so
// log()) synchronously: a later `let` would still be in its TDZ.
let redactorDelLog = null;
const redactorSoloSecretos = registroSesion.crearRedactor();
// Must run before the LH_DEV_URL suffix below — dev becomes "Aude-dev".
app.setName(PRODUCT_NAME);
const managedDev = !app.isPackaged && process.argv.includes("--lh-managed-dev");
const development = managedDev || Boolean(process.env.LH_DEV_URL);
// One-time move of the settings folder from the product's previous name
// (migracion-nombre.cjs). Runs before anything reads userData; the browser
// helper owns no user data and must not touch it. Logged once from main().
let migracionNombre = null;
// A launch with its own --user-data-dir (the installer's warm-up run) must not move the real folder.
if (!process.argv.includes("--browser-service") && !process.argv.some((a) => a.startsWith("--user-data-dir"))) {
	try {
		migracionNombre = require("./migracion-nombre.cjs").migrarNombre({
			appData: app.getPath("appData"),
			datosLocales: process.platform === "win32"
				? (process.env.LOCALAPPDATA || path.join(app.getPath("home"), "AppData", "Local"))
				: path.join(app.getPath("home"), ".local", "share"),
			sufijo: development ? "-dev" : "",
		});
	} catch (err) {
		migracionNombre = { error: String(err?.message ?? err) };
	}
}
let managedDevChild;
const AUTH_FILE = () => path.join(app.getPath("userData"), "auth.json");
// Packaged server paths (LH_DATA_DIR, ESTUDIO_KB_DIR, KBOL_ALMACEN, ESTUDIO_UV),
// resolved by main() from <userData>/rutas.json (rutas.cjs). There is NO
// default under userData: a missing file or path stops the launch. Dev
// (LH_DEV_URL) leaves this null — Arrancar.ps1 sets the variables itself.
let rutasServidor = null;
// KBOL gestionado por la app (kbol-gestionado.cjs): {base, uv} cuando ni rutas.json ni el entorno fijan uno.
let kbolAGestionar = null;
const DATA_DIR = () => rutasServidor?.LH_DATA_DIR;

// Resolve the saved palette before window creation; renderer reports keep
// it current after live saves. This helper needs no compiled server bundle.
const { normalizeAppearance, themeSourceFor, serverDataDir, readAppearance, chromeColors } = require("./appearance-chrome.cjs");
let appearance = normalizeAppearance(null);

function applyChrome(win) {
	if (win.isDestroyed()) return;
	const colors = chromeColors(appearance);
	win.setBackgroundColor(colors.color);
	if (process.platform !== "darwin") win.setTitleBarOverlay(colors);
}

/** The packaged standalone server (extraResources → Resources/server).
 *  In dev LH_DEV_URL short-circuits everything: no spawn, no packaging —
 *  the window points at the running `next dev` server (full HMR). */
function serverEntry() {
	// extraResources ships the whole .next payload under server/standalone/
	// (copied from .next with an explicit filter — see electron-builder.yml).
	return path.join(process.resourcesPath, "server", "standalone", "server.js");
}

// ─── Single instance: two instances would fight over the data dir ─────────
// ─── Browser-service helper (Wave E stage 3, owner 2026-10-10) ────────
// The render engines for agent jobs: PDFs and SVGs rasterize natively
// (pdfjs+Skia, resvg — no browser); DEMOS execute JS and need one. The
// app's own Chromium serves that via this helper — the server spawns
//   <this binary> --browser-service
// and connects over CDP (system Chrome stays the fallback). Handshake:
// the helper prints "BROWSER_SERVICE_CDP <port>" on stdout once the CDP
// endpoint listens. Lifetime: parent IPC disconnect/death = quit.
// MUST run before the single-instance lock — a helper is a second
// instance of this very binary, and before the LH_DEV_URL redirect — the
// helper owns no user data at all.
if (process.argv.includes("--browser-service")) {
	const { waitForBrowserService } = require("./browser-service-readiness.cjs");
	const { useTemporaryProfile } = require("./browser-service-profile.cjs");
	// Demos run here with model-written code: a throwaway profile per launch, never shared with the app or with the
	// previous run, deleted on quit (H1/H7). Before app ready, which is when Chromium reads userData.
	useTemporaryProfile(app);
	// A demo must not open windows of its own: the page-level request filter only covers the page it was given.
	app.on("web-contents-created", (_event, contents) => {
		contents.setWindowOpenHandler(() => ({ action: "deny" }));
	});
	// Own the helper's entire startup lifetime, including the readiness wait.
	const lifetime = new AbortController();
	const parentClosed = () => {
		lifetime.abort(new Error("browser-service parent IPC disconnected"));
		app.quit();
	};
	(async () => {
		try {
			// Full Windows Electron replaces stdin with synthetic EOF. Use the
			// real Node IPC channel, and refuse to start an unowned helper.
			if (!process.channel || !process.connected) throw new Error("browser-service requires connected parent IPC");
			process.once("disconnect", parentClosed);
			app.dock?.hide();
			const port = await freePort();
			// Must land before app-ready for Chromium to pick it up.
			app.commandLine.appendSwitch("remote-debugging-port", String(port));
			await app.whenReady();
			// A hidden window keeps the app lifecycle ordinary on every
			// platform (no window-all-closed handler is installed here).
			const win = new BrowserWindow({ show: false });
			await win.loadURL("about:blank");
			// Window load is not a DevTools HTTP readiness barrier. Confirm the
			// endpoint before both production and smoke clients see the handshake.
			await waitForBrowserService(port, { signal: lifetime.signal });
			if (!lifetime.signal.aborted) console.log(`BROWSER_SERVICE_CDP ${port}`);
		} catch (err) {
			if (lifetime.signal.aborted) return; // Parent disconnect is normal.
			console.error("browser-service failed:", err);
			app.exit(1);
		}
	})();
} else {
	// Dev shell (LH_DEV_URL) runs BESIDE the packaged app, not instead of it:
	// its own userData so (a) the single-instance lock — checked below — doesn't
	// silently kill it, and (b) it never reads/writes the real app's
	// localStorage, auth.json, or logs. Must run before the lock check.
	if (development) {
		app.setPath("userData", `${app.getPath("userData")}-dev`);
	}

	// The whole normal boot — lock included — lives in this else: a helper is
	// a SECOND instance of this very binary on purpose (the running app owns
	// the lock), so it must never reach this check.
	if (!app.requestSingleInstanceLock()) {
		app.quit();
	} else {
		app.on("second-instance", () => {
			const win = BrowserWindow.getAllWindows()[0];
			if (win) {
				if (win.isMinimized()) win.restore();
				win.focus();
			}
		});
		main();
	}
}

let serverProcess = null;
let chatgpt = null;
let chatgptChild = null;
let subscriptions = null;
let subscriptionChild = null;
// Per-launch request capability, never OAuth tokens and never renderer state.
let desktopAPISecret = null;
let reopenWindow = null;
const trustedAppWindows = new Set();
// Fork HarnessAcademico (2026-11): local session log (registro.cjs). Null when
// disabled (off by default when packaged; HA_REGISTRO / "registro" in rutas.json override) or before main().
let registro = null;
let observadorVentanas = null;
let saliendo = false;
const inicioCarcasa = Date.now();

// A GUI shell must never die to a stray exception (EPIPE dialogs, a race
// in an event handler): the window + child server are the product, and
// anything main-side is recoverable by logging it. Log-and-continue.
process.on("uncaughtException", (err) => {
	try {
		log(`uncaught: ${err?.stack ?? err}`);
		registro?.evento("carcasa", "error", { mensaje: String(err?.stack ?? err) }, "error");
	} catch {
		/* nothing left to write to */
	}
});

/** A free TCP port (listen(0) → the kernel assigns one). The close→spawn
 *  race is theoretical; localhost ports are rarely contended, and a failed
 *  spawn surfaces in the health check with the child's stderr in the log. */
function freePort() {
	return new Promise((resolve, reject) => {
		const srv = net.createServer();
		srv.listen(0, "127.0.0.1", () => {
			const { port } = srv.address();
			srv.close(() => resolve(port));
		});
		srv.on("error", reject);
	});
}

/** BYOK keys: auth.json in userData, flat {VAR: value} map, 0600 —
 *  SERVER-MANAGED since the auth-keys wave (2026-09-19). This shell no
 *  longer reads or injects it: the child gets LH_AUTH_FILE below and does
 *  its own read/reflect/write, so a key saved in the settings page takes
 *  effect on the next model call — no restart. Real environment variables
 *  still win over the file inside the child (its documented rule). */

// Main.log redaction (H12): see log() below and the declarations before the boot block.
function log(line) {
	const stamp = new Date().toISOString();
	// Redacted once, for the console and the file alike. A broken redactor must never let the raw line through.
	let clean;
	try {
		// Built on first use (home, userData and app paths are known from the start); refreshed in main() once the data, knowledge, store and uv paths are.
		redactorDelLog ??= crearRedactorDelEquipo();
		clean = redactorDelLog.sustituir(String(line));
	} catch {
		clean = redactorSoloSecretos.sustituir(String(line));
	}
	// The stdout write is guarded (EPIPE hardening, 2026-10-10): a packaged
	// app launched with a consumer-owned pipe (a launcher that exits, a
	// piped run) must not die on its next log line when the pipe breaks.
	// The file below stays the durable channel.
	try {
		console.log(`[lh ${stamp}] ${clean}`);
	} catch {
		/* stdout gone — userData/logs/main.log still carries it */
	}
	// Belt and braces: also append to userData/logs so a misbehaving child
	// can be diagnosed after the window is gone. Best effort only.
	try {
		const dir = path.join(app.getPath("userData"), "logs");
		fs.mkdirSync(dir, { recursive: true });
		const file = path.join(dir, "main.log");
		// Fork HarnessAcademico: rotate at 5 MB, keeping one previous copy.
		try {
			if (fs.statSync(file).size > 5 * 1024 * 1024) fs.renameSync(file, `${file}.1`);
		} catch { /* no file yet */ }
		fs.appendFileSync(file, `[${stamp}] ${clean}\n`);
	} catch {
		/* best effort */
	}
}

/** El redactor con las rutas de este equipo, etiquetadas; el enmascarado del nombre de estudio lo suma el registro de sesión. */
function crearRedactorDelEquipo(dataDir) {
	const rutas = rutasServidor ?? process.env;
	return registroSesion.crearRedactor({
		rutas: {
			"<datos>": rutas.LH_DATA_DIR ?? dataDir,
			"<conocimiento>": rutas.ESTUDIO_KB_DIR,
			"<almacen>": rutas.KBOL_ALMACEN,
			"<uv>": rutas.ESTUDIO_UV,
			"<userData>": app.getPath("userData"),
			"<app>": app.isPackaged ? process.resourcesPath : path.join(__dirname, ".."),
			"~": app.getPath("home"),
		},
		secretos: [rutas.ESTUDIO_NOMBRE],
	});
}

function startServer(port) {
	const child = spawn(
		process.execPath,
		// Only the macOS backend needs this: Next's native title setter
		// otherwise checks this Node-mode process in as a foreground app.
		process.platform === "darwin"
			? ["--require", path.join(process.resourcesPath, "server-title-guard.cjs"), serverEntry()]
			: [serverEntry()],
		{
			cwd: path.dirname(serverEntry()),
			env: {
				...process.env,
				ELECTRON_RUN_AS_NODE: "1",
				NODE_ENV: "production",
				PORT: String(port),
				HOSTNAME: "127.0.0.1", // the server defaults to 0.0.0.0 — never
				// Paths from rutas.json (an environment variable already won there).
				...rutasServidor,
				// The auth/keys store — the child reads AND writes this file itself
				// (no env injection anymore: a spawn-time copy would shadow every
				// settings-page key change until restart; env wins over file).
				LH_AUTH_FILE: AUTH_FILE(),
				// Local dictation engine (ticket 12i), shipped under resources/stt.
				LH_STT_DIR: path.join(process.resourcesPath, "stt"),
				LH_DESKTOP_SERVER: "1",
				LH_DESKTOP_API_SECRET: desktopAPISecret,
			},
			stdio: ["ignore", "pipe", "pipe", "ipc"],
		},
	);
	serverProcess = child;
	chatgptChild = attachChatGPTChild(child, chatgpt);
	subscriptionChild = attachSubscriptionChild(child, subscriptions);
	const fwd = (buf) => buf.toString().trimEnd().split("\n").forEach((l) => l && log(`server: ${l}`));
	// stdout line by line: session-log lines (@@registro) must arrive whole.
	let pending = "";
	child.stdout.on("data", (buf) => {
		const lines = (pending + buf.toString()).split("\n");
		pending = lines.pop() ?? "";
		for (const raw of lines) {
			const l = raw.replace(/\r$/, "");
			if (registro?.desdeServidor(l)) continue;
			if (l) log(`server: ${l}`);
		}
	});
	child.stderr.on("data", fwd);
	child.on("exit", (code, signal) => {
		log(`server exited (code=${code} signal=${signal})`);
		registro?.evento("carcasa", "servidor-terminado", { codigo: code, senal: signal, mensaje: `servidor terminado (code=${code} signal=${signal})` }, saliendo ? "info" : "error");
		serverProcess = null;
		chatgptChild?.dispose();
		chatgptChild = null;
		subscriptionChild?.dispose();
		subscriptionChild = null;
		chatgpt?.close();
		subscriptions?.close();
	});
	return child;
}

function killServer() {
	saliendo = true; // the session log then records the server exit as expected
	if (managedDevChild) {
		const child = managedDevChild;
		managedDevChild = undefined;
		require("./managed-dev.cjs").stopManagedDev(child);
	}
	chatgpt?.close();
	subscriptions?.close();
	if (!serverProcess) return;
	const child = serverProcess;
	serverProcess = null;
	child.kill("SIGTERM");
	setTimeout(() => {
		try {
			child.kill("SIGKILL");
		} catch {
			/* already gone */
		}
	}, 3000);
}

/** Links leaving the app window may open only in a browser or mail client:
 *  the same schemes chat markdown makes clickable. Other schemes (smb:,
 *  file:, search-ms:, any app's custom handler) are dropped, and only the
 *  scheme is logged. */
const EXTERNAL_LINK_SCHEMES = new Set(["http:", "https:", "mailto:"]);
function openExternalLink(target) {
	let scheme = "unparseable";
	try {
		scheme = new URL(target).protocol;
	} catch { /* logged below */ }
	if (EXTERNAL_LINK_SCHEMES.has(scheme)) {
		void shell.openExternal(target);
		return;
	}
	log(`external link blocked (scheme ${scheme.slice(0, 40)})`);
}

/** Filtro de red de los subframes (iframes de widgets y demos): solo datos locales y /vendor/.
 *  Las peticiones del documento principal no pasan por aquí. Electron admite un único
 *  oyente de onBeforeRequest por sesión; onBeforeSendHeaders es otro evento y no se toca. */
function installSubframeRequestGuard(origin) {
	session.defaultSession.webRequest.onBeforeRequest({ urls: ["<all_urls>"] }, (details, callback) => {
		if (!subframes.isSubframeRequest(details) || subframes.subframeRequestAllowed(details.url, origin)) {
			callback({});
			return;
		}
		log(`subframe request blocked (${subframes.describeForLog(details.url)})`);
		callback({ cancel: true });
	});
}

/** Security posture (all defaults asserted explicitly; the guards are the
 *  checklist's own recommendations for localhost-app shells):
 *  - deny-by-default permission handler allowing only our loopback origin
 *    (groundwork for the mic/STT milestone — Electron auto-approves by
 *    default, we do not);
 *  - will-navigate pinned to the app origin; window.open always denied —
 *    external links go to the real browser via shell.openExternal, for
 *    http, https and mailto only (openExternalLink). */
function createWindow(url) {
	const win = new BrowserWindow({
		width: 1440,
		height: 900,
		title: DISPLAY_NAME,
		// Merged chrome (owner, 2026-09-17): the system title bar is gone;
		// the app's own 60px header bands ARE the title bar. The traffic
		// lights float over the sidebar's LH wordmark band, vertically
		// Aligned to the PHASE PILL's drawn box, not the band's geometric
		// center (owner ask, 2026-09-17): macOS centers each 12px circle at
		// y+6.75, and the pill box center measures 29.25 in the running app
		// (band 0–59.5, pill box 19–39.5) — y 22.5 lands the circles at
		// 29.25, exactly on the pill. Wordmark gutter: components/sidebar.tsx.
		// Dragging comes from the renderer's .lh-drag bands (app/globals.css).
		...(process.platform === "darwin"
			? { titleBarStyle: "hiddenInset", trafficLightPosition: { x: 16, y: 22.5 } }
			: {
				titleBarStyle: "hidden",
				// Native min/max/close on the right, at the OS's compact default
				// height. Do not force the zoom-invariant native overlay to match
				// the renderer's 60 CSS px bar: zooming out would cover its border.
				// The renderer reserves the actual width via env(titlebar-area-*).
				titleBarOverlay: chromeColors(appearance),
				// Keep the custom bar alone; Alt reveals the native menu.
				autoHideMenuBar: true,
			}),
		webPreferences: {
			contextIsolation: true,
			sandbox: true,
			nodeIntegration: false,
			// DevTools only in development (H13): a packaged window cannot open them by menu, shortcut or API.
			devTools: !app.isPackaged,
			...(development ? { additionalArguments: ["--lh-web-subscriptions"] } : {}),
			preload: path.join(__dirname, "preload.cjs"),
		},
		// Live-resize + first-paint flash (owner, 2026-09-17): during a resize
		// the native window surface changes size before Chromium's compositor
		// has a frame at the new size, and the gap shows the window's NATIVE
		// background — Electron's default is white, glaring on a dark app.
		// The app's background for the rendered mode fills the lag instead
		// (chromeColors). `show: false` + ready-to-show is the same treatment
		// for first paint: the window appears only once the page has
		// actually rendered.
		backgroundColor: chromeColors(appearance).color,
		show: false,
		// Narrow-window behavior (owner, 2026-09-17): 640px is the floor —
		// below it even a wrapped chrome row gets cramped and the chat header
		// (lights gutter 92 + toggle + title) runs out of room. The sidebar
		// auto-closes below 928 = 640 + 288 (sidebar) in the renderer
		// (components/sidebar.tsx, SIDEBAR_AUTOCLOSE); its "lh:expand-window"
		// IPC widens the window back to that threshold.
		minWidth: 640,
		minHeight: 600,
	});

	trustedAppWindows.add(win);
	win.once("closed", () => trustedAppWindows.delete(win));
	const allowedOrigin = () => new URL(url).origin;
	// Deny-by-default; the ONLY grants are media (mic/STT groundwork) and
	// clipboard-sanitized-write — the copy affordances in the transcript
	// (md-blocks copy corners) call navigator.clipboard.writeText(), which
	// Chromium only honors with that permission (chrome-melt tweaks wave,
	// 2026-09-19; before this grant every copy silently rejected). Still
	// loopback-origin only — Electron's default is auto-approve-everything,
	// and we do not ship that.
	// "local-fonts": the appearance section's reading-font picker (2026-09-26).
	const allowedPermissions = new Set(["media", "clipboard-sanitized-write", "local-fonts"]);
	const fromOwnOrigin = (origin, permission) =>
		origin === allowedOrigin() && allowedPermissions.has(permission);
	session.defaultSession.setPermissionRequestHandler((_wc, permission, callback, details) => {
		const requestOrigin = details.requestingUrl ? new URL(details.requestingUrl).origin : null;
		callback(fromOwnOrigin(requestOrigin, permission));
	});
	session.defaultSession.setPermissionCheckHandler((_wc, permission, origin) => {
		return fromOwnOrigin(origin, permission);
	});

	win.webContents.on("will-navigate", (event, target) => {
		if (new URL(target).origin !== allowedOrigin()) {
			event.preventDefault();
			openExternalLink(target);
		}
	});
	// Subframes (iframes con sandbox de widgets y demos): no navegan a ningún sitio salvo su
	// propio documento incrustado. El frame principal sigue con will-navigate.
	win.webContents.on("will-frame-navigate", (event) => {
		if (event.isMainFrame || subframes.subframeNavigationAllowed(event.url)) return;
		event.preventDefault();
		log(`subframe navigation blocked (${subframes.describeForLog(event.url)})`);
	});
	// Las redirecciones del frame principal también quedan en el origen de la app (sin abrir fuera).
	win.webContents.on("will-redirect", (event) => {
		if (!event.isMainFrame || !subframes.mainFrameRedirectBlocked(event.url, allowedOrigin())) return;
		event.preventDefault();
		log(`main-frame redirect blocked (${subframes.describeForLog(event.url)})`);
	});
	win.webContents.setWindowOpenHandler(({ url: target }) => {
		openExternalLink(target);
		return { action: "deny" };
	});

	void win.loadURL(url);
	// Zoom truth reaches the renderer for EVERY load (reload, nav): the
	// renderer's --lh-zoom must never go stale. The fallback catcher below
	// covers ⌘= / layout variants the menu's ⌘Plus may not claim — menu-
	// claimed keys never reach before-input-event, so exactly one of the
	// two applies any given zoom keypress.
	win.webContents.on("did-finish-load", () => {
		win.webContents.send("lh:zoom", win.webContents.getZoomFactor());
	});
	win.webContents.on("before-input-event", (event, input) => {
		// Belt and braces with `devTools: false`: F12 and Ctrl/Cmd+Shift+I/J/C do nothing in a packaged window (H13).
		if (app.isPackaged && input.type === "keyDown" && isDevToolsShortcut(input)) {
			event.preventDefault();
			return;
		}
		if (input.type !== "keyDown" || !(input.meta || input.control)) return;
		if (input.key === "=" || input.key === "+") zoomStep(win, +1);
		else if (input.key === "-") zoomStep(win, -1);
		else if (input.key === "0") applyZoom(win, 1);
		else return;
		event.preventDefault();
	});

	win.once("ready-to-show", () => win.show());
	observadorVentanas?.observar(win, allowedOrigin());
	return win;
}

/* ── Zoom (owner round 7, 2026-10-05): ⌘±/⌘0 as an OWNED ladder ──────────
 * The stock zoomIn/zoomOut roles change zoomLevel silently — the renderer
 * never learns the factor, and the native traffic lights (physical-fixed,
 * hiddenInset) drift out of relation to the scaled chrome: the graph
 * button rides away from them zoomed in, content slides under them
 * zoomed out. Here zoom is explicit: a factor ladder, applied through
 * setZoomFactor, and broadcast to the renderer ("lh:zoom" — it publishes
 * --lh-zoom so gutter lengths can divide by it and stay PHYSICAL-
 * constant). The traffic lights themselves stay at their construction
 * position ({x:16, y:22.5} — Electron 44 has NO runtime setter, only
 * the BrowserWindow option), which is HIG-correct anyway: native lights
 * hug the window corner while the web chrome compensates around them.
 * Vertical note: at large factors the taller bands' content centers
 * drift below the fixed lights — accepted (the alternative, moving the
 * lights, is impossible without rebuilding the window). */
const ZOOM_LADDER = [0.75, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2];

/* ── Actualizaciones (fork HarnessAcademico) ──────────────────────────────
 *
 * Única conexión que la app hace por su cuenta: mirar si hay una versión
 * nueva publicada y bajarla. Sin telemetría. electron-updater solo pide
 * `latest.yml` y, si hay versión más nueva, el instalador (+ blockmap) a
 * GitHub Releases del repo público (electron-builder.yml publish →
 * app-update.yml dentro del paquete). No envía identificadores ni datos de
 * uso. Los borradores de release no los ve: solo las publicadas.
 *
 * Reglas duras:
 *  - DEV NUNCA ACTUALIZA: !app.isPackaged ni siquiera carga electron-updater.
 *  - EL ACTUALIZADOR NUNCA TUMBA LA APP: cada evento y cada comprobación se
 *    captura y se registra (feed caído, disco lleno... solo líneas de log).
 *  - Automáticas: al arrancar y cada 6 h con la app abierta, mientras
 *    general.autoUpdate no sea false. La manual (menú o Ajustes) siempre va.
 *  - Sin prereleases ni downgrades. Instalador sin firmar: por eso
 *    verifyUpdateCodeSignature es false en electron-builder.yml.
 *
 * Instalación: la actualización descargada se aplica al salir
 * (autoInstallOnAppQuit). El aviso del renderer ofrece reiniciar ya vía
 * "lh:update-install"; se mata antes el servidor hijo, porque vive dentro
 * de la carpeta de instalación que el instalador va a reemplazar. */
const UPDATE_CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;
let autoUpdater = null; // electron-updater's, solo en builds empaquetadas
// Observational only: this snapshot NEVER gates a check, download or install.
// The revision lets late subscribers reject an older in-flight IPC snapshot.
let updateState = { status: "idle", version: null, revision: 0 };

function reportUpdateStatus(status, version = null) {
	try {
		// A later check/error must not hide an update already staged for quit.
		if (updateState.status === "downloaded" && status !== "downloaded") return;
		updateState = { status, version: typeof version === "string" ? version : null, revision: updateState.revision + 1 };
		for (const win of BrowserWindow.getAllWindows()) {
			try {
				win.webContents.send("lh:update-status", updateState);
			} catch {
				/* window mid-teardown — snapshot retrieval covers a later load */
			}
		}
	} catch {
		/* Status reporting must never interrupt the updater. */
	}
}

/** Read the SAME data directory passed to the packaged server. Only an
 * explicit false opts out; absent/corrupt/unreadable settings keep updates ON.
 * Re-read for each automatic check so saving the toggle needs no restart. */
function automaticUpdatesEnabled() {
	try {
		const settings = JSON.parse(fs.readFileSync(path.join(DATA_DIR(), "settings.json"), "utf8"));
		return settings?.general?.autoUpdate !== false;
	} catch {
		return true;
	}
}

function checkForUpdates({ manual = false } = {}) {
	if (!autoUpdater) return;
	if (!manual && !automaticUpdatesEnabled()) {
		log("auto-update: automatic check skipped (turned off in Settings)");
		return;
	}
	// Do not gate on display state: a stale spinner/error must never disable
	// future background checks. electron-updater owns its in-flight work.
	autoUpdater
		.checkForUpdates()
		.then((result) => {
			// A declined check (e.g. an unsupported package) establishes no
			// latest-version claim. Real results arrive through updater events.
			if (!result) reportUpdateStatus("idle");
		})
		.catch((err) => {
			log(`update check failed: ${err?.message ?? err}`);
			reportUpdateStatus("error");
		});
}

function installUpdateNow() {
	// Kill the server BEFORE the quit-and-install (see block comment).
	try {
		killServer();
	} catch {
		/* already dead */
	}
	autoUpdater?.quitAndInstall();
}

function setupAutoUpdater() {
	if (!app.isPackaged) {
		log("auto-update: desactivado en desarrollo");
		reportUpdateStatus("disabled");
		return;
	}
	try {
		({ autoUpdater } = require("electron-updater"));
		autoUpdater.autoDownload = true;
		autoUpdater.autoInstallOnAppQuit = true;
		autoUpdater.allowPrerelease = false;
		autoUpdater.allowDowngrade = false;
		autoUpdater.logger = {
			info: (m) => log(`auto-update: ${m}`),
			warn: (m) => log(`auto-update: ${m}`),
			error: (m) => log(`auto-update: ${m}`),
			debug: () => {},
		};
		autoUpdater.on("checking-for-update", () => reportUpdateStatus("checking"));
		autoUpdater.on("update-available", (info) => reportUpdateStatus("downloading", info?.version));
		autoUpdater.on("update-not-available", () => reportUpdateStatus("up-to-date"));
		autoUpdater.on("download-progress", (p) => {
			// Un evento por fragmento: solo el primero cambia lo que ve el usuario.
			if (updateState.status !== "downloading") reportUpdateStatus("downloading", updateState.version);
			log(`auto-update: descargado ${Math.round(p?.percent ?? 0)}%`);
		});
		autoUpdater.on("update-downloaded", (info) => {
			log(`auto-update: versión ${info?.version} lista para instalar`);
			reportUpdateStatus("downloaded", info?.version);
		});
		autoUpdater.on("error", (err) => {
			log(`auto-update: error: ${err?.message ?? err}`);
			reportUpdateStatus("error");
		});
	} catch (err) {
		autoUpdater = null;
		log(`auto-update: no se pudo iniciar: ${err?.message ?? err}`);
		reportUpdateStatus("error");
	}
}

/** One result surface for manual checks. Preload buffers the navigation
 * request until React subscribes, including when all macOS windows closed. */
function checkForUpdatesFromMenu() {
	try {
		const win = BrowserWindow.getAllWindows()[0] ?? reopenWindow?.();
		if (win) {
			if (win.isMinimized()) win.restore();
			win.focus();
			const openSettings = () => {
				try { win.webContents.send("lh:open-settings", "general"); } catch { /* window closed */ }
			};
			if (win.webContents.isLoadingMainFrame()) win.webContents.once("did-finish-load", openSettings);
			else openSettings();
		}
	} catch {
		/* Navigation failure must not prevent the manual check. */
	}
	checkForUpdates({ manual: true });
}

/** «Ayuda › Repetir el tutorial» y «Ayuda › Recorrer la app»: piden a la ventana que lance el tutorial otra vez o solo su
 * recorrido por las secciones (`canal`). El preload guarda el aviso hasta que React se suscribe, también si se reabre la ventana. */
function repetirTutorialDesdeMenu(canal = "lh:tutorial-repetir") {
	try {
		const win = BrowserWindow.getAllWindows()[0] ?? reopenWindow?.();
		if (!win) return;
		if (win.isMinimized()) win.restore();
		win.focus();
		const pedir = () => {
			try { win.webContents.send(canal); } catch { /* window closed */ }
		};
		if (win.webContents.isLoadingMainFrame()) win.webContents.once("did-finish-load", pedir);
		else pedir();
	} catch {
		/* Sin ventana no hay tutorial que repetir. */
	}
}

function zoomStep(win, dir) {
	const current = win.webContents.getZoomFactor();
	const next =
		dir > 0
			? ZOOM_LADDER.find((f) => f > current + 0.001) ?? ZOOM_LADDER[ZOOM_LADDER.length - 1]
			: [...ZOOM_LADDER].reverse().find((f) => f < current - 0.001) ?? ZOOM_LADDER[0];
	applyZoom(win, next);
}

function applyZoom(win, factor) {
	factor = Math.min(2, Math.max(0.75, factor)); // ladder clamps; ⌘0 = 1
	win.webContents.setZoomFactor(factor);
	win.webContents.send("lh:zoom", factor);
}

/** The keys Chromium (and Electron's default menu) use to open DevTools. */
function isDevToolsShortcut(input) {
	if (input.key === "F12") return true;
	return Boolean((input.control || input.meta) && input.shift && ["i", "j", "c"].includes(String(input.key).toLowerCase()));
}

/** macOS needs an application menu with the Edit roles — without one,
 *  Cmd+C/V/A do nothing in the renderer. Everything else stays minimal. */
function installMenu() {
	const template = [
		{
			label: DISPLAY_NAME,
			submenu: [
				{ role: "about" },
				// Solo con actualizador (build empaquetada). El resultado se muestra en
				// Ajustes → General. installMenu() corre antes de setupAutoUpdater(), por
				// eso se decide con app.isPackaged y no con `autoUpdater`.
				...(app.isPackaged ? [{ label: "Buscar actualizaciones…", click: () => checkForUpdatesFromMenu() }] : []),
				{ type: "separator" },
				{ role: "hide" },
				{ role: "hideOthers" },
				{ type: "separator" },
				{ role: "quit" },
			],
		},
		{ label: "Edit", submenu: [{ role: "undo" }, { role: "redo" }, { type: "separator" }, { role: "cut" }, { role: "copy" }, { role: "paste" }, { role: "selectAll" }] },
		{
			label: "View",
			submenu: [
				{ role: "reload" },
				// DevTools only in development (H13): the installed app has no entry for them.
				...(app.isPackaged ? [] : [{ role: "toggleDevTools" }]),
				{ type: "separator" },
				// OWNED zoom (see applyZoom): the roles change zoomLevel
				// silently; these broadcast the factor and re-seat the
				// traffic lights. The renderer's --lh-zoom depends on
				// hearing every change.
				{
					label: "Actual Size",
					accelerator: "CommandOrControl+0",
					click: () => applyZoom(BrowserWindow.getAllWindows()[0], 1),
				},
				{
					label: "Zoom In",
					accelerator: "CommandOrControl+Plus",
					click: () => zoomStep(BrowserWindow.getAllWindows()[0], +1),
				},
				{
					label: "Zoom Out",
					accelerator: "CommandOrControl+-",
					click: () => zoomStep(BrowserWindow.getAllWindows()[0], -1),
				},
				{ type: "separator" },
				{ role: "togglefullscreen" },
			],
		},
		{ role: "windowMenu" },
		{ label: "Ayuda", role: "help", submenu: [
			{ label: "Repetir el tutorial", click: () => repetirTutorialDesdeMenu() },
			{ label: "Recorrer la app", click: () => repetirTutorialDesdeMenu("lh:tutorial-recorrido") },
		] },
	];
	Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

/** Starts the local session log, or leaves it off. Paths that identify the learner
 *  (home, userData, the rutas.json folders, the app folder) are replaced by
 *  labels in every event; the configured study name is masked. */
function iniciarRegistro(dataDir) {
	try {
		if (!registroSesion.registroActivo({ env: process.env, archivoRutas: path.join(app.getPath("userData"), "rutas.json"), empaquetada: app.isPackaged })) {
			log("session log: disabled");
			return;
		}
		const redactor = redactorDelLog ?? crearRedactorDelEquipo(dataDir);
		registro = registroSesion.crearRegistro({ raiz: path.join(app.getPath("userData"), "logs", "sesiones"), redactor });
		// The server emits its events only when asked (src/server/registro.ts).
		process.env.HA_REGISTRO_CANAL = "1";
		const { powerMonitor } = require("electron");
		observadorVentanas = registroSesion.crearObservador({ registro, inactividad: () => powerMonitor.getSystemIdleTime() });
		registro.evento("carcasa", "sesion-iniciada", {
			formato: registroSesion.FORMATO,
			version: app.getVersion(),
			modo: app.isPackaged ? "instalado" : "desarrollo",
			electron: process.versions.electron,
			chrome: process.versions.chrome,
			node: process.versions.node,
			so: `${process.platform} ${require("node:os").release()} ${process.arch}`,
		});
		app.on("child-process-gone", (_event, details) => {
			if (details?.reason === "clean-exit") return;
			registro?.evento("carcasa", "proceso-caido", { mensaje: `proceso ${details?.type} terminado: ${details?.reason}`, tipo: details?.type, motivo: details?.reason, codigo: details?.exitCode }, "error");
		});
		app.on("will-quit", () => registro?.cerrar());
		process.on("exit", () => registro?.cerrar());
		log(`session log: ${path.basename(registro.carpeta)}`);
	} catch (err) {
		registro = null;
		observadorVentanas = null;
		log(`session log unavailable: ${err?.message ?? err}`);
	}
}

async function main() {
	if (migracionNombre) {
		const linea = migracionNombre.error ? `name migration failed: ${migracionNombre.error}` : require("./migracion-nombre.cjs").resumen(migracionNombre);
		if (linea) log(linea);
	}
	app.on("window-all-closed", () => {
		chatgpt?.pause();
		subscriptions?.pause();
		// macOS convention: the app stays resident, reactivated from the Dock.
		if (process.platform !== "darwin") app.quit();
	});

	// The child must not outlive us — cover every quit path.
	app.on("before-quit", killServer);
	process.on("exit", killServer);
	process.on("SIGHUP", killServer);

	await app.whenReady();

	// Packaged: the working paths come from rutas.json or the launch stops
	// here, before any server, window or data access. Never a silent default.
	if (!development) {
		const archivoRutas = path.join(app.getPath("userData"), "rutas.json");
		// Another computer (no rutas.json yet): ask where the folders go and
		// create them only on confirmation (primer-uso.cjs). Never silent.
		const primerUso = require("./primer-uso.cjs");
		if (primerUso.necesitaPrimerUso({ archivo: archivoRutas, env: process.env })) {
			let hecho;
			try {
				hecho = await primerUso.prepararPrimerUso({
					archivo: archivoRutas, documentos: app.getPath("documents"), dialog,
				});
			} catch (err) {
				log(`first run failed: ${err?.message ?? err}`);
				dialog.showErrorBox("Aude no puede arrancar", `No se pudieron crear las carpetas de datos.\n\n${err?.message ?? err}`);
				app.exit(1);
				return;
			}
			if (!hecho.ok) {
				log("first run cancelled by the user");
				app.exit(0);
				return;
			}
			log(`first run: rutas.json created for ${hecho.base}`);
		}
		const rutas = resolverRutas({ archivo: archivoRutas, env: process.env });
		if (!rutas.ok) {
			log(`rutas.json: ${rutas.mensaje.replace(/\n+/g, " | ")}`);
			dialog.showErrorBox("Aude no puede arrancar", rutas.mensaje);
			app.exit(1);
			return;
		}
		rutasServidor = rutas.entorno;
		// uv, git y el gancho: los del instalador si no hay otros (herramientas.cjs).
		const { resolverHerramientas } = require("./herramientas.cjs");
		const herramientas = resolverHerramientas({
			env: process.env, empaquetada: app.isPackaged, recursos: process.resourcesPath, raiz: path.join(__dirname, ".."), fijadas: rutasServidor,
		});
		Object.assign(rutasServidor, herramientas.entorno);
		redactorDelLog = crearRedactorDelEquipo(); // now with the data, knowledge, store and uv paths
		log(`tools: uv ${herramientas.uv.ruta ?? "del PATH"} (${herramientas.uv.origen}) · git ${herramientas.git.ruta ?? "del PATH"} (${herramientas.git.origen})`);
		// KBOL: el que fijan rutas.json o ESTUDIO_KBOL_DIR; si no, la copia que gestiona la app.
		if (!rutasServidor.ESTUDIO_KBOL_DIR) {
			const kbolGestionado = require("./kbol-gestionado.cjs");
			kbolAGestionar = { base: kbolGestionado.carpetaBase({ env: process.env, home: app.getPath("home") }), uv: rutasServidor.ESTUDIO_UV ?? "uv" };
			rutasServidor.ESTUDIO_KBOL_DIR = kbolGestionado.carpetaDe(kbolAGestionar.base);
			rutasServidor.ESTUDIO_KBOL_ESTADO = kbolGestionado.archivoEstado(kbolAGestionar.base);
		}
	}

	// The data folder (JSON files, no write arbitration) is shared by the
	// packaged app and the dev shell, so only one may be open: a lock file
	// with our PID (cerrojo.cjs; Arrancar.ps1 reads the same file). Taken
	// before any server is spawned or reached; released when the process exits.
	const dataDir = serverDataDir({
		devUrl: development, env: process.env,
		packagedDataDir: DATA_DIR(), repoRoot: path.join(__dirname, ".."),
	});
	let cerrojo;
	try {
		cerrojo = tomarCerrojo(dataDir, development ? "desarrollo" : "compilado");
	} catch (err) {
		log(`lock failed: ${err?.message ?? err}`);
		dialog.showErrorBox("Aude no puede arrancar", `No se pudo crear el cerrojo en ${dataDir}.\n\n${err?.message ?? err}`);
		app.exit(1);
		return;
	}
	if (!cerrojo.ok) {
		log(`already open in ${cerrojo.modo} mode (pid ${cerrojo.pid}) — exiting`);
		if (!cerrojo.pid) dialog.showErrorBox("Cerrojo de datos incompleto", `Cierra ambas versiones de Aude. Si el problema continúa, revisa el archivo harnessacademico.lock de ${dataDir} antes de retirarlo manualmente.`);
		else dialog.showErrorBox("Aude ya está abierto", `Aude ya está abierto en modo ${cerrojo.modo ?? "desconocido"} (PID ${cerrojo.pid}).\n\nCiérralo antes de abrir otro: comparten la carpeta de datos.`);
		app.exit(1);
		return;
	}
	process.on("exit", cerrojo.liberar);

	// main.log redacted from here on, with this machine's paths (also when the session log is off).
	redactorDelLog = crearRedactorDelEquipo(dataDir);

	// Local session log (registro.cjs): one folder per launch under
	// userData/logs/sesiones, summary written on quit. Never blocks startup.
	iniciarRegistro(dataDir);

	// Fork HarnessAcademico: which KBOL checkout the server will use, with its
	// commit and versions, so the log says which revision wrote the base.
	// Same resolution as Estudio (rutas.json/env, else the copy this app manages).
	try {
		const { describirKbol, lineaKbol } = require("./kbol-version.cjs");
		const kbolDir = rutasServidor?.ESTUDIO_KBOL_DIR ?? process.env.ESTUDIO_KBOL_DIR;
		if (kbolDir) log(lineaKbol(describirKbol(kbolDir)));
	} catch (err) {
		log(`kbol: not described (${err?.message ?? err})`);
	}
	// The managed copy is downloaded and prepared in the background, without
	// asking and without blocking the launch; a failure is logged and retried
	// at the next launch (never throws).
	if (kbolAGestionar) {
		void require("./kbol-gestionado.cjs").prepararKbol({ ...kbolAGestionar, log });
	}

	// Read the same record/custom theme the server uses before constructing
	// any native window, including the external development shell.
	appearance = readAppearance(dataDir);
	nativeTheme.themeSource = themeSourceFor(appearance.mode);

	// Dev mode: point at a running `next dev` server (LH_DEV_URL) — no
	// spawn, no packaging, full HMR. The rest of this shell still applies
	// (guards, menu, single instance).
	let devUrl = process.env.LH_DEV_URL;
	if (managedDev) {
		try {
			const { startManagedDev } = require("./managed-dev.cjs");
			const logDev = (line) => { if (!registro?.desdeServidor(line)) log(line); };
			// Managed dev has the same per-launch capability as the packaged app; the external
			// LH_DEV_URL server (launched by hand) keeps the documented browser-only model.
			desktopAPISecret = randomBytes(32).toString("hex");
			const { url, child } = await startManagedDev(path.join(__dirname, ".."), process.env.LH_DEV_NODE, logDev, (started) => { managedDevChild = started; }, {
				LH_DESKTOP_SERVER: "1",
				LH_DESKTOP_API_SECRET: desktopAPISecret,
				// This child has no IPC to Electron: sign-in uses the web transport the window already selects.
				LH_SUSCRIPCIONES_WEB: "1",
			});
			devUrl = url;
			child.once("exit", (code, signal) => {
				log(`Next dev exited (code=${code}, signal=${signal})`);
				if (managedDevChild !== child) return;
				app.exit(1);
			});
		} catch (error) {
			log(`Next dev startup failed: ${error.message}`);
			dialog.showErrorBox("Aude no puede arrancar", error.message);
			app.exit(1);
			return;
		}
	}
	let espera; // wait notice shown while the packaged server warms up
	const url = devUrl ?? `http://127.0.0.1:${await freePort()}`;
	installSubframeRequestGuard(new URL(url).origin);
	if (!devUrl) desktopAPISecret = randomBytes(32).toString("hex");
	if (desktopAPISecret) {
		const ownedOrigin = new URL(url).origin;
		// All URLs, not only /api: remove the header again on external redirects.
		session.defaultSession.webRequest.onBeforeSendHeaders({ urls: ["<all_urls>"] }, (details, callback) => {
			callback({ requestHeaders: desktopAPIHeaders(details, ownedOrigin, desktopAPISecret, [...trustedAppWindows]) });
		});
	}
	if (!devUrl) {
		chatgpt = createChatGPT({
			store: fileStore(path.join(app.getPath("userData"), "chatgpt-credentials.json")),
			openExternal: (target) => shell.openExternal(target),
			onChange: (value) => {
				chatgptChild?.send(value);
				for (const win of BrowserWindow.getAllWindows()) win.webContents.send("lh:chatgpt:changed");
			},
		});
		subscriptions = createSubscriptions({
			directory: app.getPath("userData"),
			loadSDK: () => loadSubscriptionSDK(path.dirname(serverEntry())),
			openExternal: (target) => shell.openExternal(target),
			onChange: (snapshot) => {
				subscriptionChild?.send(snapshot);
				for (const win of BrowserWindow.getAllWindows()) win.webContents.send("lh:subscriptions:changed");
			},
		});
		await subscriptions.ready;
		// Cold first launch after installing can take half a minute: say so.
		espera = require("./primer-arranque.cjs").esperarConAviso({ BrowserWindow, appearance, title: DISPLAY_NAME });
		log(`starting server: ${serverEntry()}`);
		log(`data dir: ${DATA_DIR()}${fs.existsSync(AUTH_FILE()) ? " · auth.json: present" : " · auth.json: ABSENT (no BYOK keys yet)"}`);
		try {
			const child = startServer(new URL(url).port);
			const identity = createHash("sha256").update(desktopAPISecret).digest("hex");
			await require("./dev-server-readiness.cjs").waitForPackagedServer(url + "/desktop-ready", child, identity);
		} catch (error) {
			killServer();
			espera?.cerrar();
			if (espera?.cancelada) { log("startup cancelled: wait window closed by the user"); app.exit(0); return; }
			log(`server startup failed: ${error.message}`);
			dialog.showErrorBox("Aude no puede arrancar", error.message);
			app.exit(1);
			return;
		}
		log(`server up: ${url}`);
		registro?.evento("carcasa", "servidor-listo", { ms: Date.now() - inicioCarcasa });
	} else {
		log(`dev mode: ${devUrl} — waiting for server`);
		const { waitForDevServer } = require("./dev-server-readiness.cjs");
		const startup = new AbortController();
		const cancelStartup = () => startup.abort(new Error("Development startup cancelled by application quit"));
		app.once("before-quit", cancelStartup);
		try {
			await waitForDevServer(devUrl, { signal: startup.signal, ...(managedDev ? { timeoutMs: 180000 } : {}) });
			if (startup.signal.aborted) return;
			log(`dev server ready: ${devUrl}`);
			registro?.evento("carcasa", "servidor-listo", { ms: Date.now() - inicioCarcasa });
		} catch (error) {
			if (!startup.signal.aborted) {
				log(`dev server startup failed: ${error?.message ?? error}`);
				app.exit(1);
			}
			return;
		} finally {
			app.removeListener("before-quit", cancelStartup);
		}
	}

	// Renderer controls contain no token/URL/code operation. The separate server
	// child is the only recipient of credential leases over inherited IPC.
	ipcMain.handle("lh:chatgpt:control", async (event, command) => {
		if (!trustedAppWindows.has(BrowserWindow.fromWebContents(event.sender)) || !trustedSender(event, new URL(url).origin, BrowserWindow)) return { error: "Untrusted desktop request." };
		if (!chatgpt || !serverProcess?.connected) return { available: false, pending: false, activeId: null, accounts: [], error: "ChatGPT sign-in requires the desktop app's private server connection. Browser-only and externally launched development servers keep API-key connections." };
		return chatGPTControl(command, chatgpt);
	});

	ipcMain.handle("lh:subscriptions:control", async (event, command) => {
		if (!trustedAppWindows.has(BrowserWindow.fromWebContents(event.sender)) || !trustedSender(event, new URL(url).origin, BrowserWindow)) throw new Error("Untrusted desktop request.");
		if (!subscriptions || !serverProcess?.connected) {
			if (command?.op === "status") return [];
			throw new Error("Subscription sign-in requires the desktop app's private server connection.");
		}
		return subscriptionControl(command, subscriptions);
	});

	// The dev shell has no browser tabs. Only a one-use action on its own
	// Next server may be resolved here; never accept an arbitrary external URL.
	ipcMain.handle("lh:subscriptions:web-browser", async (event, action) => {
		if (!devUrl || !trustedAppWindows.has(BrowserWindow.fromWebContents(event.sender)) || !trustedSender(event, new URL(url).origin, BrowserWindow)) throw new Error("Untrusted development request.");
		await openWebSubscriptionBrowser(action, new URL(url).origin, { openExternal: (target) => shell.openExternal(target), desktopSecret: desktopAPISecret });
	});

	// Concesiones de acceso a ficheros (H1/H3): cada gesto nativo se convierte aqui en una ficha firmada con el
	// secreto de escritorio, que el renderer no conoce. Con el servidor externo de desarrollo (LH_DEV_URL) no hay
	// secreto y estos manejadores responden "no disponible".
	const concesionesDeps = () => ({ BrowserWindow, dialog, trustedAppWindows, origin: new URL(url).origin, secreto: desktopAPISecret });
	ipcMain.handle("lh:attachment:pick", (event, mode) => pickAttachmentPath(event, mode, concesionesDeps()));
	ipcMain.handle("lh:concesiones:archivos", (event, rutas) => concesionesIpc.concederArchivos(event, rutas, concesionesDeps()));
	ipcMain.handle("lh:concesiones:carpeta", (event) => concesionesIpc.elegirCarpetaPermitida(event, concesionesDeps()));
	ipcMain.handle("lh:concesiones:amplio", (event) => concesionesIpc.confirmarAccesoAmplio(event, concesionesDeps()));
	ipcMain.handle("lh:concesiones:investigar", (event, chatId) => concesionesIpc.permitirInvestigar(event, chatId, concesionesDeps()));

	installMenu();

	// Auto-update (Wave C): wire the updater before the window so the
	// banner channel is live from first paint; the first check and the 6h
	// interval fire after it below. setupAutoUpdater's contract: failures
	// are log lines — this can never block boot.
	setupAutoUpdater();
	// Same sender rule as lh:update:get/check. ipcMain.on has no reply channel,
	// so an untrusted request is dropped and logged.
	ipcMain.on("lh:update-install", (event) => {
		if (!trustedAppWindows.has(BrowserWindow.fromWebContents(event.sender)) || !trustedSender(event, new URL(url).origin, BrowserWindow)) {
			log("auto-update: ignored install request from an untrusted sender");
			return;
		}
		installUpdateNow();
	});
	ipcMain.handle("lh:update:get", (event) => {
		if (!trustedAppWindows.has(BrowserWindow.fromWebContents(event.sender)) || !trustedSender(event, new URL(url).origin, BrowserWindow)) throw new Error("Untrusted desktop request.");
		return updateState;
	});
	ipcMain.handle("lh:update:check", (event) => {
		if (!trustedAppWindows.has(BrowserWindow.fromWebContents(event.sender)) || !trustedSender(event, new URL(url).origin, BrowserWindow)) throw new Error("Untrusted desktop request.");
		checkForUpdates({ manual: true });
	});

	// Sidebar-at-narrow-window (owner, 2026-09-17): the renderer auto-closes
	// the sidebar below SIDEBAR_AUTOCLOSE (928px); opening it again at that
	// width asks the window to widen instead — the layout never has to
	// accommodate a narrow window + open sidebar. Top-left stays fixed, the
	// window grows right. No-op when already wide.
	// The renderer's first paint can race did-finish-load — it asks for
	// the current factor itself (mirrors "lh:zoom" pushes).
	ipcMain.handle("lh:zoom:get", (event) => BrowserWindow.fromWebContents(event.sender)?.webContents.getZoomFactor() ?? 1);
	ipcMain.on("lh:expand-window", (event) => {
		const win = BrowserWindow.fromWebContents(event.sender);
		if (!win) return;
		const { x, y, width, height } = win.getBounds();
		const target = SIDEBAR_AUTOCLOSE;
		if (width < target) win.setBounds({ x, y, width: target, height });
	});
	// The renderer reports every appearance write (and the record on load):
	// the chrome follows without a restart.
	ipcMain.on("lh:appearance", (event, next) => {
		if (!trustedAppWindows.has(BrowserWindow.fromWebContents(event.sender)) || !trustedSender(event, new URL(url).origin, BrowserWindow)) return;
		appearance = normalizeAppearance(next);
		nativeTheme.themeSource = themeSourceFor(appearance.mode);
		for (const win of BrowserWindow.getAllWindows()) applyChrome(win);
	});
	reopenWindow = () => { chatgpt?.resume(); subscriptions?.resume(); return createWindow(url); };
	app.on("activate", () => {
		if (BrowserWindow.getAllWindows().length === 0) reopenWindow();
	});
	createWindow(url);
	espera?.cerrar(); // only after the real window exists: closing the last one quits
	log(`window open: ${url}`);
	// Startup + 6h checks stay main-owned and read the current preference.
	// No renderer subscription is required; late loads retrieve the snapshot.
	if (autoUpdater) {
		checkForUpdates();
		setInterval(() => checkForUpdates(), UPDATE_CHECK_INTERVAL_MS);
	}
}
