# Themes

**Settings → Appearance → Theme** sets the app's UI palette.
The factory theme is **Aude** (light): it is what you see until you pick another one, and a saved choice is never changed. The app does not follow the system light/dark setting (the theme alone decides the variant), so there is no automatic light/dark pairing; **Aude noche** is one click away in Settings. The other presets stay available: Default (the original dark palette), Catppuccin
Latte, Frappé, Macchiato and Mocha, Rosé Pine and Rosé Pine Dawn, Gruvbox Dark, Ivory, Pastel, Limpio, Papel, NvChad Onedark and the two brand themes **Aude** (light) and **Aude noche** (dark).
Each theme declares whether it is dark or light. The native window background
follows the effective background, including your override; native control symbols
choose a contrasting ink. Mermaid diagrams follow the theme's light/dark mode.
Generated figures keep their own colors and existing inversion controls.

## Overriding single colors

The **Colors** block under the theme grid has one field per theme color. A filled
field wins over the active theme; an empty field uses the theme's value, shown in
its hint. Overrides are kept when you switch themes, so a background you like
survives a change of palette. **Reset all** clears every override.

`background`, `bold` and `italic` keep their pre-theme settings keys
(`appearance.background`, `mdRendering.boldColor`, `mdRendering.italicColor`), so
values set in older versions keep working.

## Theme files

**Export JSON** downloads the active theme with your overrides applied. Importing
that file back reproduces what is on screen. **Import JSON** accepts a file in this
shape:

```json
{
	"name": "My Theme",
	"mode": "dark",
	"colors": {
		"background": "#1e1e2e",
		"surface": "#313244",
		"border": "#45475a",
		"text": "#cdd6f4",
		"textMuted": "#a6adc8",
		"accent": "#cba6f7",
		"bold": "#b4befe",
		"italic": "#f5c2e7",
		"code": "#fab387",
		"error": "#f38ba8",
		"success": "#a6e3a1",
		"warning": "#f9e2af"
	}
}
```

All twelve colors are required, as `#rgb` or `#rrggbb` hex. `mode` is `"dark"` or
`"light"`. A file with a missing or invalid key is refused, and the error names
the key.

| Key | Where it shows |
|---|---|
| `background` | Page background |
| `surface` | Cards, popovers, inputs; hover states derive from it |
| `border` | Borders and input outlines |
| `text` | Body text |
| `textMuted` | Secondary text and hints |
| `accent` | Focus rings, toggles, the selected theme card |
| `bold` | **Bold** text in lessons |
| `italic` | *Italic* text in lessons |
| `code` | Inline `code` in lessons |
| `error` | Errors, wrong answers, destructive actions |
| `success` | Correct answers, connected states |
| `warning` | Warnings and partial states |

## Optional brand keys

A theme file may also carry an optional `extras` object with brand tokens beyond
the twelve colors. Every key is optional and a missing one is derived from the
twelve colors, so existing themes and files keep working. Values are `#rgb` or
`#rrggbb`; `lumbreResaltado` may also be `#rrggbbaa`. Each one is exposed as a CSS
variable on `<html>`.

| Key | CSS variable | Where it shows | Fallback |
|---|---|---|---|
| `realce` | `--lh-realce` | Hover, selected row, the learner's chat bubble | `surface` shifted like the hover surface |
| `lineaControl` | `--lh-linea-control` | Outline of inputs, checkboxes, a switch that is off | `textMuted` |
| `prusiaSuave` | `--lh-prusia-suave` | Background of a tutor note or proposal | `accent` at 12 % over `background` |
| `lumbre` | `--lh-lumbre` | Base of the learner's highlight (never text) | `warning` |
| `lumbreResaltado` | `--lh-lumbre-resaltado` | The highlight fill itself | `lumbre` at 35 % (light) / 25 % (dark) |
| `sobreTinta` | `--lh-sobre-tinta` | Text on a `text`-colored fill | `background` |
| `sobrePrusia` | `--lh-sobre-prusia` | Text on an `accent` fill | `background` |

```json
"extras": { "realce": "#f1eee8", "lumbreResaltado": "#e9a93a59" }
```

An invalid `extras` key refuses the file and the error names it. Export keeps
`extras` when the theme has them.

## Where custom themes live

Imported themes are saved as `<id>.json` in the `themes/` folder of the app data
directory (`data/themes/` in a development checkout, or under Electron `userData`
in the desktop app). The id is a slug of the name; a name that collides with an
existing theme gets a `-2`, `-3`… suffix. Preset ids are reserved.

Removing the active custom theme switches back to Default and keeps your overrides.
If the selected file is removed or becomes invalid outside the app, the UI falls
back to Default; the next appearance save also repairs the saved selection, so
font and other appearance edits remain available.
