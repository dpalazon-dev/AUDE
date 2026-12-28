import assert from "node:assert/strict";
import { it } from "node:test";
import { FACTORY_SETTINGS, resolveSettings, sanitizeUserSettings } from "../src/core/index.ts";
import { parseAppearanceSettingsBody } from "../src/server/settings-body.ts";
import { resolveAppearance } from "../components/settings/appearance.tsx";

// «Mostrar detalles técnicos»: desactivado por defecto.

it("showTechnicalDetails defaults OFF in factory, existing records, and both resolution paths", () => {
	assert.equal(FACTORY_SETTINGS.appearance.showTechnicalDetails, false);
	for (const appearance of [undefined, {}, { proseFontSize: 20 }, { showReasoning: false }]) {
		assert.equal(resolveSettings({ version: 1, appearance }).appearance.showTechnicalDetails, false);
		assert.equal(resolveAppearance(appearance).showTechnicalDetails, false);
	}
	for (const showTechnicalDetails of [true, false]) {
		const appearance = { showTechnicalDetails, proseFontSize: 20 };
		const parsed = parseAppearanceSettingsBody(appearance);
		assert.ok(parsed.ok);
		assert.deepEqual(parsed.settings, appearance);
		const record = sanitizeUserSettings({ version: 1, appearance });
		assert.deepEqual(record?.appearance, appearance);
		assert.equal(resolveSettings(record).appearance.showTechnicalDetails, showTechnicalDetails);
		assert.equal(resolveAppearance(record?.appearance).showTechnicalDetails, showTechnicalDetails);
	}
});

it("invalid showTechnicalDetails writes are rejected; invalid disk values are dropped, never coerced", () => {
	for (const value of [null, "true", "false", 0, 1, [], {}]) {
		const parsed = parseAppearanceSettingsBody({ showTechnicalDetails: value });
		assert.equal(parsed.ok, false, JSON.stringify(value));
		if (!parsed.ok) assert.equal(parsed.error, "showTechnicalDetails must be a boolean");
		const record = sanitizeUserSettings({ version: 1, appearance: { showTechnicalDetails: value, proseFontSize: 20 } });
		assert.deepEqual(record?.appearance, { proseFontSize: 20 }, JSON.stringify(value));
		assert.equal(resolveSettings(record).appearance.showTechnicalDetails, false);
	}
});

// «Mostrar detalles técnicos» absorbió «Mostrar el razonamiento del tutor» (16-dic-2026): el ajuste antiguo ya no existe.
it("a stored showReasoning (either value) is dropped on read and never changes what is visible", () => {
	for (const showReasoning of [true, false]) {
		const record = sanitizeUserSettings({ version: 1, appearance: { showReasoning, proseFontSize: 20 } });
		assert.deepEqual(record?.appearance, { proseFontSize: 20 });
		const resolved = resolveSettings(record).appearance;
		assert.equal("showReasoning" in resolved, false);
		assert.equal(resolved.showTechnicalDetails, false, "the readable line stays; nothing visible changes");
		const parsed = parseAppearanceSettingsBody({ showReasoning, showTechnicalDetails: true });
		assert.ok(parsed.ok, "an old client that still sends it is not rejected");
		assert.deepEqual(parsed.settings, { showTechnicalDetails: true });
	}
	assert.equal("showReasoning" in FACTORY_SETTINGS.appearance, false);
	assert.equal("showReasoning" in resolveAppearance({}), false);
});
