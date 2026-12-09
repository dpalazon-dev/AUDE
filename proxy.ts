import { NextResponse, type NextRequest } from "next/server";
import { apiRequestRefusal } from "./src/server/desktop-access.ts";

/** Lectura (GET/HEAD) de una ruta bajo /vendor/ sin escapes ni segmentos de salto. */
function vendorCorsAllowed(method: string, pathname: string): boolean {
	if (!pathname.startsWith("/vendor/")) return false;
	if (method !== "GET" && method !== "HEAD") return false;
	return !pathname.includes("%") && !pathname.includes("\\") && !pathname.split("/").includes("..");
}

/** Protects API methods, including SSE and spending/settings routes.
 * No public callback or worker bypass: legitimate self-HTTP still needs the capability. */
export function proxy(request: NextRequest) {
	// Bibliotecas locales de widgets y demos (public/vendor). Sus iframes tienen origen opaco ("null") y el navegador pide
	// las fuentes de KaTeX con CORS: sin esta cabecera no cargan. Son ficheros publicos de solo lectura, sin datos.
	// La cabecera solo se concede a lecturas de una ruta literal: cualquier otra cosa bajo /vendor/ (escrituras, `%`,
	// segmentos `..`) sigue el camino normal, sin CORS, y se juzga como una peticion cualquiera.
	if (vendorCorsAllowed(request.method, request.nextUrl.pathname)) {
		const response = NextResponse.next();
		response.headers.set("Access-Control-Allow-Origin", "*");
		return response;
	}
	const refusal = apiRequestRefusal(request);
	if (refusal) {
		return NextResponse.json(
			{ error: refusal },
			{ status: 403, headers: { "Cache-Control": "no-store" } },
		);
	}
	return NextResponse.next();
}

export const config = {
	// Every API route, /api itself included, y las bibliotecas locales (/vendor/, solo para la cabecera CORS de arriba).
	// Must remain static literals.
	matcher: ["/api", "/api/:path*", "/vendor/:path*"],
};
