# First-steps demos (GIFs and MP4)

Source of the five GIFs and the video in `docs/assets/primeros-pasos/` (Spanish) and
`docs/assets/first-steps/` (English). The scenes are **stageshow** scenes: a simulated interface
in React and plain CSS with an animated cursor, reproducing the real app with the light Aude
theme. All the data shown (spaces, notes, plans) is made up. This folder is a development tool,
not part of the app: it is excluded from the TypeScript project, ESLint and the installer.

## Layout

| Path | Content |
|---|---|
| `src/es/`, `src/en/` | Scene components per language: window and sidebar (`ui.tsx`), home, plan page and the five scenes (data, model, plan, notebook, practice). Same structure, different strings |
| `src/main.tsx`, `src/*.css`, `src/stage.ts` | Shared entry point and styles. `?scene=1..5\|outro&mode=gif\|mp4&lang=es\|en&record=1` |
| `kit/` | Vendored stageshow kit (MIT), trimmed. See `kit/README.md` and `kit/LICENSE` |
| `fonts/` | Inter static woff2 (SIL OFL 1.1, `fonts/OFL.txt`) |
| `render.mjs` | Renders with a virtual clock (each frame lasts exactly 1/30 s) and assembles GIFs and MP4 with ffmpeg |
| `shots.sh` | Renders stills at given times, for review |

The two language trees diverge only in strings; a scene change has to be made in both.

## Requirements

- Node 24.
- Google Chrome or Chromium. By default Playwright launches the installed Chrome; otherwise set
  `CHROME_PATH` to the executable.
- `ffmpeg` in the `PATH` (the only external tool `render.mjs` calls; no gifsicle).

```sh
cd tools/demos
npm install
```

The dependencies (react, react-dom, lucide-react, vite, @vitejs/plugin-react, playwright-core)
are declared here and installed into `tools/demos/node_modules/` (ignored by git).

## Commands

`LANG` selects the language: `es` (default) or `en` (locale forms such as `en_US.UTF-8` also
work). Output goes to `tools/demos/out/<lang>/` (ignored by git).

```sh
LANG=en node render.mjs still 4 12000   # one PNG of scene 4 at 12 s
LANG=en node render.mjs frames 4 gif    # frames of one scene
LANG=en node render.mjs gif             # the five GIFs (or: gif 4)
LANG=en node render.mjs mp4             # full video: five scenes + closing card
LANG=en node render.mjs publish         # copy GIFs and MP4 into docs/assets/first-steps/
LANG=es node render.mjs publish         # ... or docs/assets/primeros-pasos/ (Spanish file names)
```

GIF palette: `GIF_COLORS` (default 256) and `GIF_DITHER` (default `bayer:bayer_scale=3`).

## Output format

Keep the published formats: GIFs at **900x558, 15 fps**; MP4 at **1920x1080, 30 fps**
(H.264, yuv420p, faststart). The app window is designed at 1200x744 and the GIF scales it by
0.75; the video shows it at 1:1 next to the step text.

If a render produces a different frame count from the previous one (the first run after a
fresh `npm install` once did, with Vite still optimising dependencies), render it again: the
virtual clock makes the result deterministic. The committed `4-cuaderno.gif` and
`4-notebook.gif` have 263 and 268 frames.
