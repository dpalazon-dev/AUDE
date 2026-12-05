import { FuseV1Options, getCurrentFuseWire } from "@electron/fuses";

// FuseState de @electron/fuses (no se exporta desde el índice): el byte que el binario guarda por fusible.
const FuseState = { DISABLE: 48, ENABLE: 49 };

// Los fusibles que el paquete debe llevar. Es la misma tabla que `electronFuses` en electron-builder.yml
// (tests/electron-fuses.test.ts comprueba que coinciden). runAsNode sigue activo porque el servidor de Next
// se lanza con ELECTRON_RUN_AS_NODE=1 (electron/main.cjs).
/** @type {Record<string, [number, boolean]>} */
export const FUSIBLES_ESPERADOS = {
	runAsNode: [FuseV1Options.RunAsNode, true],
	enableCookieEncryption: [FuseV1Options.EnableCookieEncryption, true],
	enableNodeOptionsEnvironmentVariable: [FuseV1Options.EnableNodeOptionsEnvironmentVariable, false],
	enableNodeCliInspectArguments: [FuseV1Options.EnableNodeCliInspectArguments, false],
	enableEmbeddedAsarIntegrityValidation: [FuseV1Options.EnableEmbeddedAsarIntegrityValidation, true],
	onlyLoadAppFromAsar: [FuseV1Options.OnlyLoadAppFromAsar, true],
	grantFileProtocolExtraPrivileges: [FuseV1Options.GrantFileProtocolExtraPrivileges, false],
};

/** Lee los fusibles del ejecutable y falla si alguno difiere de la tabla. */
export async function comprobarFusibles(exe) {
	const lectura = await getCurrentFuseWire(exe);
	const distintos = [];
	for (const [nombre, [indice, valor]] of Object.entries(FUSIBLES_ESPERADOS)) {
		const esperado = valor ? FuseState.ENABLE : FuseState.DISABLE;
		if (lectura[indice] !== esperado) distintos.push(`${nombre}: esperado ${valor}, leído ${lectura[indice]}`);
	}
	if (distintos.length) throw new Error(`Fusibles de Electron distintos de la tabla en ${exe}:\n  ${distintos.join("\n  ")}`);
}
