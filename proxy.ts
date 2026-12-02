import { NextResponse, type NextRequest } from "next/server";
import { apiRequestRefusal } from "./src/server/desktop-access.ts";

/** Protects API methods, including SSE and spending/settings routes.
 * No public callback or worker bypass: legitimate self-HTTP still needs the capability. */
export function proxy(request: NextRequest) {
	// Bibliotecas locales de widgets y demos (public/vendor). Sus iframes tienen origen opaco ("null") y el navegador pide
	// las fuentes de KaTeX con CORS: sin esta cabecera no cargan. Son ficheros publicos de solo lectura, sin datos.
	if (request.nextUrl.pathname.startsWith("/vendor/")) {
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
