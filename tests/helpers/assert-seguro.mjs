// Guarda contra el cuelgue del PC: cuando falla un assert.equal(nodoDOM, otroNodo) (o con elementos/fibras de React),
// node:assert construye el mensaje con util.inspect a profundidad enorme sobre todo el grafo de linkedom + React y la
// memoria se dispara. Precargada con `--import`, esta guarda envuelve los comparadores de node:assert y de
// node:assert/strict: si algún argumento es «peligroso» compara por identidad y, si falla, lanza un AssertionError con
// mensaje corto y sin `actual`/`expected` que contengan los objetos. En los demás casos delega en el original.
import assert from "node:assert";
import strict from "node:assert/strict";

const GUARDA = Symbol.for("harnessacademico.assert-seguro");
const PROFUNDIDAD = 4;

const esObjeto = (v) => typeof v === "object" && v !== null;

/** Nodo del DOM, elemento React o con claves internas de React (fibras, props). */
export function esPeligroso(v) {
	if (!esObjeto(v)) return false;
	try {
		if (typeof v.nodeType === "number") return true;
		if ("$$typeof" in v) return true;
		for (const k of Object.keys(v)) if (k.startsWith("__react")) return true;
	} catch {
		return true;
	}
	return false;
}

/** ¿Hay algún objeto peligroso en el valor o, en arrays/objetos llanos, a poca profundidad? */
function contienePeligro(v, nivel = 0, vistos = new Set()) {
	if (esPeligroso(v)) return true;
	if (!esObjeto(v) || nivel >= PROFUNDIDAD || vistos.has(v)) return false;
	vistos.add(v);
	const proto = Object.getPrototypeOf(v);
	if (!Array.isArray(v) && proto !== Object.prototype && proto !== null) return false;
	try {
		return Object.values(v).some((x) => contienePeligro(x, nivel + 1, vistos));
	} catch {
		return true;
	}
}

/** Descripción breve y sin recorrer el grafo. */
export function describir(v) {
	if (esPeligroso(v)) {
		try {
			if (typeof v.nodeType === "number") {
				const id = v.id ? `#${v.id}` : "";
				const cls = typeof v.getAttribute === "function" && v.getAttribute("class") ? `.${String(v.getAttribute("class")).trim().split(/\s+/).slice(0, 3).join(".")}` : "";
				return `<${String(v.nodeName ?? "nodo").toLowerCase()}${id}${cls}>`;
			}
			if ("$$typeof" in v) return `<elemento React ${typeof v.type === "string" ? v.type : (v.type?.displayName ?? v.type?.name ?? "?")}>`;
		} catch { /* nada */ }
		return "<objeto interno de React/DOM>";
	}
	if (Array.isArray(v)) return `[array de ${v.length}]`;
	if (esObjeto(v)) return `[objeto ${Object.getPrototypeOf(v)?.constructor?.name ?? "sin prototipo"}]`;
	if (typeof v === "string") return JSON.stringify(v.length > 60 ? `${v.slice(0, 60)}…` : v);
	return String(v);
}

/** Igualdad estructural donde los objetos peligrosos se comparan por identidad. */
function iguales(a, b, estricto, nivel = 0) {
	if (esPeligroso(a) || esPeligroso(b)) return a === b;
	if (!esObjeto(a) || !esObjeto(b)) return estricto ? Object.is(a, b) : a == b || (a !== a && b !== b); // eslint-disable-line eqeqeq
	if (a === b) return true;
	if (nivel >= 20) return false;
	if (Array.isArray(a) !== Array.isArray(b)) return false;
	if (estricto && Object.getPrototypeOf(a) !== Object.getPrototypeOf(b)) return false;
	const ka = Object.keys(a);
	const kb = Object.keys(b);
	if (ka.length !== kb.length) return false;
	return ka.every((k) => Object.prototype.hasOwnProperty.call(b, k) && iguales(a[k], b[k], estricto, nivel + 1));
}

function fallar(mensaje, operador, a, b, original) {
	if (mensaje instanceof Error) throw mensaje;
	const texto = mensaje ?? `${describir(a)} ${operador} ${describir(b)}`;
	const error = new assert.AssertionError({ message: String(texto), actual: describir(a), expected: describir(b), operator: operador });
	error.generatedMessage = mensaje === undefined;
	if (original) Error.captureStackTrace?.(error, original);
	throw error;
}

// [método, ¿profundo?, ¿estricto?, ¿negado?]
const COMPARADORES = [
	["equal", false, false, false],
	["notEqual", false, false, true],
	["strictEqual", false, true, false],
	["notStrictEqual", false, true, true],
	["deepEqual", true, false, false],
	["deepStrictEqual", true, true, false],
	["notDeepEqual", true, false, true],
	["notDeepStrictEqual", true, true, true],
];

function parchear(objetivo, soloEstricto) {
	if (!objetivo || objetivo[GUARDA]) return;
	for (const [nombre, profundo, estricto, negado] of COMPARADORES) {
		const original = objetivo[nombre];
		if (typeof original !== "function") continue;
		const estrictoReal = estricto || soloEstricto;
		const envuelto = function (actual, esperado, mensaje) {
			const peligro = profundo ? contienePeligro(actual) || contienePeligro(esperado) : esPeligroso(actual) || esPeligroso(esperado);
			// Se reenvían los argumentos tal cual llegaron: node:assert rechaza un `message` explícito `undefined`.
			if (!peligro) return Reflect.apply(original, this, arguments);
			const ok = profundo ? iguales(actual, esperado, estrictoReal) : actual === esperado;
			if (ok === negado) {
				fallar(mensaje, negado ? `${nombre} (no debían ser iguales)` : nombre, actual, esperado, envuelto);
			}
		};
		Object.defineProperty(envuelto, "name", { value: nombre });
		objetivo[nombre] = envuelto;
	}
	Object.defineProperty(objetivo, GUARDA, { value: true });
}

parchear(assert, false);
parchear(strict, true);
if (assert.strict) parchear(assert.strict, true);
