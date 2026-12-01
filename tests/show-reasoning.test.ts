import assert from "node:assert/strict";
import { it } from "node:test";
import { FACTORY_SETTINGS, resolveSettings, sanitizeUserSettings } from "../src/core/index.ts";
import { parseAppearanceSettingsBody } from "../src/server/settings-body.ts";
import { resolveAppearance } from "../components/settings/appearance.tsx";

// HarnessAcademico: «Mostrar el razonamiento del tutor». Model: tests/code-ligatures.test.tsx.

it("showReasoning defaults ON in factory, existing records, and both resolution paths", () => {
	assert.equal(FACTORY_SETTINGS.appearance.showReasoning, true);
	for (const appearance of [undefined, {}, { proseFontSize: 20 }]) {
		assert.equal(resolveSettings({ version: 1, appearance }).appearance.showReasoning, true);
		assert.equal(resolveAppearance(appearance).showReasoning, true);
	}
	for (const showReasoning of [true, false]) {
		const appearance = { showReasoning, proseFontSize: 20 };
		const parsed = parseAppearanceSettingsBody(appearance);
		assert.ok(parsed.ok);
		assert.deepEqual(parsed.settings, appearance);
		const record = sanitizeUserSettings({ version: 1, appearance });
		assert.deepEqual(record?.appearance, appearance);
		assert.equal(resolveSettings(record).appearance.showReasoning, showReasoning);
		assert.equal(resolveAppearance(record?.appearance).showReasoning, showReasoning);
	}
});

it("invalid showReasoning writes are rejected; invalid disk values are dropped, never coerced", () => {
	for (const value of [null, "true", "false", 0, 1, [], {}]) {
		const parsed = parseAppearanceSettingsBody({ showReasoning: value });
		assert.equal(parsed.ok, false, JSON.stringify(value));
		if (!parsed.ok) assert.equal(parsed.error, "showReasoning must be a boolean");
		const record = sanitizeUserSettings({ version: 1, appearance: { showReasoning: value, proseFontSize: 20 } });
		assert.deepEqual(record?.appearance, { proseFontSize: 20 });
		assert.equal(resolveSettings(record).appearance.showReasoning, true);
	}
});
