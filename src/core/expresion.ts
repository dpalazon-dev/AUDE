/**
 * Intérprete seguro de expresiones numéricas, compartido por servidor y cliente (ADR 0010).
 *
 * Lo usan las superficies declarativas (A2UI) que dibujan funciones y lecturas en vivo: el modelo envía expresiones como
 * datos (`tf*(k1+1)/(tf+k1)`) y aquí se compilan a una función pura. Sin `eval` ni `Function`: análisis descendente
 * recursivo sobre una gramática cerrada.
 *
 *   expr   := cond ("?" expr ":" expr)?
 *   cond   := comp (("&&" | "||") comp)*
 *   comp   := suma (("<" | "<=" | ">" | ">=" | "==" | "!=") suma)?
 *   suma   := prod (("+" | "-") prod)*
 *   prod   := unario (("*" | "/" | "%") unario)*
 *   unario := ("-" | "!") unario | pot
 *   pot    := átomo ("^" unario)?          (asociativa por la derecha)
 *   átomo  := número | nombre | nombre "(" args ")" | "(" expr ")"
 *
 * Solo admite las variables declaradas, las constantes `pi` y `e`, y las funciones de `FUNCIONES`. Las comparaciones y la
 * lógica valen 1 o 0.
 */

export type Ambito = Readonly<Record<string, number>>;
export type Compilada = (ambito: Ambito) => number;

export class ErrorDeExpresion extends Error {}

const MAX_LONGITUD = 400;
const MAX_PROFUNDIDAD = 40;

/** ln Γ(x) para x > 0 (Lanczos, g = 7). */
function lgamma(x: number): number {
	const c = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
	if (x < 0.5) return Math.log(Math.PI / Math.abs(Math.sin(Math.PI * x))) - lgamma(1 - x);
	const y = x - 1;
	let a = c[0]!;
	for (let i = 1; i < 9; i++) a += c[i]! / (y + i);
	const t = y + 7.5;
	return 0.5 * Math.log(2 * Math.PI) + (y + 0.5) * Math.log(t) - t + Math.log(a);
}

/** Función error (Abramowitz y Stegun 7.1.26, error < 1,5·10⁻⁷). */
function erf(x: number): number {
	const s = Math.sign(x), z = Math.abs(x), t = 1 / (1 + 0.3275911 * z);
	const y = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-z * z);
	return s * y;
}

const FUNCIONES: Readonly<Record<string, { aridad: [number, number]; f: (...a: number[]) => number }>> = {
	gamma: { aridad: [1, 1], f: (x) => (x > 0 ? Math.exp(lgamma(x)) : NaN) },
	lgamma: { aridad: [1, 1], f: (x) => (x > 0 ? lgamma(x) : NaN) },
	erf: { aridad: [1, 1], f: erf },
	sin: { aridad: [1, 1], f: Math.sin },
	cos: { aridad: [1, 1], f: Math.cos },
	tan: { aridad: [1, 1], f: Math.tan },
	asin: { aridad: [1, 1], f: Math.asin },
	acos: { aridad: [1, 1], f: Math.acos },
	atan: { aridad: [1, 1], f: Math.atan },
	sinh: { aridad: [1, 1], f: Math.sinh },
	cosh: { aridad: [1, 1], f: Math.cosh },
	tanh: { aridad: [1, 1], f: Math.tanh },
	exp: { aridad: [1, 1], f: Math.exp },
	ln: { aridad: [1, 1], f: Math.log },
	log: { aridad: [1, 1], f: Math.log },
	log10: { aridad: [1, 1], f: Math.log10 },
	log2: { aridad: [1, 1], f: Math.log2 },
	sqrt: { aridad: [1, 1], f: Math.sqrt },
	abs: { aridad: [1, 1], f: Math.abs },
	floor: { aridad: [1, 1], f: Math.floor },
	ceil: { aridad: [1, 1], f: Math.ceil },
	round: { aridad: [1, 1], f: Math.round },
	sign: { aridad: [1, 1], f: Math.sign },
	min: { aridad: [2, 8], f: Math.min },
	max: { aridad: [2, 8], f: Math.max },
	pow: { aridad: [2, 2], f: Math.pow },
};
const CONSTANTES: Readonly<Record<string, number>> = { pi: Math.PI, e: Math.E };

type Token = { t: "num"; v: number } | { t: "id"; v: string } | { t: "op"; v: string };

function tokenizar(src: string): Token[] {
	const out: Token[] = [];
	let i = 0;
	while (i < src.length) {
		const c = src[i]!;
		if (c === " " || c === "\t" || c === "\n") { i++; continue; }
		const num = /^(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?/.exec(src.slice(i));
		if (num) { out.push({ t: "num", v: Number(num[0]) }); i += num[0].length; continue; }
		const id = /^[A-Za-z_][A-Za-z0-9_]*/.exec(src.slice(i));
		if (id) { out.push({ t: "id", v: id[0] }); i += id[0].length; continue; }
		const op = /^(<=|>=|==|!=|&&|\|\||[-+*/%^()<>?:,!])/.exec(src.slice(i));
		if (op) { out.push({ t: "op", v: op[0] }); i += op[0].length; continue; }
		throw new ErrorDeExpresion(`carácter no permitido «${c}» en la posición ${i + 1}`);
	}
	return out;
}

/** Compila `src` admitiendo solo las variables de `variables`. Lanza `ErrorDeExpresion` con un mensaje legible. */
export function compilar(src: string, variables: readonly string[]): Compilada {
	if (typeof src !== "string" || src.trim() === "") throw new ErrorDeExpresion("expresión vacía");
	if (src.length > MAX_LONGITUD) throw new ErrorDeExpresion(`expresión demasiado larga (máximo ${MAX_LONGITUD} caracteres)`);
	const tokens = tokenizar(src);
	const permitidas = new Set(variables);
	let p = 0;
	let profundidad = 0;
	const ver = () => tokens[p];
	const esOp = (v: string) => { const k = tokens[p]; return k?.t === "op" && k.v === v; };
	const esperar = (v: string) => { if (!esOp(v)) throw new ErrorDeExpresion(`se esperaba «${v}»`); p++; };
	const entrar = () => { if (++profundidad > MAX_PROFUNDIDAD) throw new ErrorDeExpresion("expresión demasiado anidada"); };

	function expr(): Compilada {
		entrar();
		const c = cond();
		if (esOp("?")) {
			p++;
			const a = expr();
			esperar(":");
			const b = expr();
			profundidad--;
			return (s) => (c(s) !== 0 ? a(s) : b(s));
		}
		profundidad--;
		return c;
	}
	function cond(): Compilada {
		let izq = comp();
		while (esOp("&&") || esOp("||")) {
			const op = (ver() as { v: string }).v;
			p++;
			const a = izq, b = comp();
			izq = op === "&&" ? (s) => (a(s) !== 0 && b(s) !== 0 ? 1 : 0) : (s) => (a(s) !== 0 || b(s) !== 0 ? 1 : 0);
		}
		return izq;
	}
	function comp(): Compilada {
		const a = suma();
		const k = ver();
		if (k?.t === "op" && ["<", "<=", ">", ">=", "==", "!="].includes(k.v)) {
			p++;
			const b = suma();
			switch (k.v) {
				case "<": return (s) => (a(s) < b(s) ? 1 : 0);
				case "<=": return (s) => (a(s) <= b(s) ? 1 : 0);
				case ">": return (s) => (a(s) > b(s) ? 1 : 0);
				case ">=": return (s) => (a(s) >= b(s) ? 1 : 0);
				case "==": return (s) => (Math.abs(a(s) - b(s)) < 1e-9 ? 1 : 0);
				default: return (s) => (Math.abs(a(s) - b(s)) >= 1e-9 ? 1 : 0);
			}
		}
		return a;
	}
	function suma(): Compilada {
		let izq = prod();
		while (esOp("+") || esOp("-")) {
			const resta = esOp("-");
			p++;
			const a = izq, b = prod();
			izq = resta ? (s) => a(s) - b(s) : (s) => a(s) + b(s);
		}
		return izq;
	}
	function prod(): Compilada {
		let izq = unario();
		while (esOp("*") || esOp("/") || esOp("%")) {
			const op = (ver() as { v: string }).v;
			p++;
			const a = izq, b = unario();
			izq = op === "/" ? (s) => a(s) / b(s) : op === "%" ? (s) => a(s) % b(s) : (s) => a(s) * b(s);
		}
		return izq;
	}
	function unario(): Compilada {
		if (esOp("-")) { p++; entrar(); const a = unario(); profundidad--; return (s) => -a(s); }
		if (esOp("!")) { p++; entrar(); const a = unario(); profundidad--; return (s) => (a(s) === 0 ? 1 : 0); }
		if (esOp("+")) { p++; return unario(); }
		return pot();
	}
	function pot(): Compilada {
		const base = atomo();
		if (esOp("^")) { p++; entrar(); const ex = unario(); profundidad--; return (s) => Math.pow(base(s), ex(s)); }
		return base;
	}
	function atomo(): Compilada {
		const k = ver();
		if (!k) throw new ErrorDeExpresion("la expresión termina antes de tiempo");
		if (k.t === "num") { p++; const v = k.v; return () => v; }
		if (k.t === "op" && k.v === "(") { p++; const a = expr(); esperar(")"); return a; }
		if (k.t === "id") {
			p++;
			if (esOp("(")) {
				const fn = FUNCIONES[k.v];
				if (!fn || !Object.hasOwn(FUNCIONES, k.v)) throw new ErrorDeExpresion(`función desconocida «${k.v}»`);
				p++;
				const args: Compilada[] = [];
				if (!esOp(")")) { args.push(expr()); while (esOp(",")) { p++; args.push(expr()); } }
				esperar(")");
				if (args.length < fn.aridad[0] || args.length > fn.aridad[1]) throw new ErrorDeExpresion(`«${k.v}» no admite ${args.length} argumentos`);
				return (s) => fn.f(...args.map((g) => g(s)));
			}
			if (permitidas.has(k.v)) { const nombre = k.v; return (s) => s[nombre] ?? NaN; }
			if (Object.hasOwn(CONSTANTES, k.v)) { const v = CONSTANTES[k.v]!; return () => v; }
			throw new ErrorDeExpresion(`variable desconocida «${k.v}» (disponibles: ${[...permitidas].join(", ") || "ninguna"})`);
		}
		throw new ErrorDeExpresion(`símbolo inesperado «${k.v}»`);
	}

	const raiz = expr();
	if (p !== tokens.length) throw new ErrorDeExpresion(`sobra «${(tokens[p] as { v: string | number }).v}» al final`);
	return raiz;
}

/** Formatea un número para leerlo en español: coma decimal, sin «-0», y «—» si no es finito. */
export function formatear(v: number, decimales = 2): string {
	if (!Number.isFinite(v)) return "—";
	const r = Number(v.toFixed(decimales));
	return (Object.is(r, -0) ? 0 : r).toLocaleString("es-ES", { minimumFractionDigits: decimales, maximumFractionDigits: decimales });
}

/** Plantilla de texto con expresiones: «a partir de tf ≈ {9*k1:1}» → «a partir de tf ≈ 10,8». Compila al construirla. */
export function compilarPlantilla(texto: string, variables: readonly string[]): (ambito: Ambito) => string {
	const trozos: Array<string | { f: Compilada; d: number }> = [];
	const re = /\{([^{}:]+)(?::(\d))?\}/g;
	let ultimo = 0;
	for (let m = re.exec(texto); m; m = re.exec(texto)) {
		trozos.push(texto.slice(ultimo, m.index));
		trozos.push({ f: compilar(m[1]!, variables), d: m[2] ? Number(m[2]) : 2 });
		ultimo = m.index + m[0].length;
	}
	trozos.push(texto.slice(ultimo));
	return (s) => trozos.map((t) => (typeof t === "string" ? t : formatear(t.f(s), t.d))).join("");
}
