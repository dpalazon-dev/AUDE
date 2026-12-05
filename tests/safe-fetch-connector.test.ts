import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import http from "node:http";
import https from "node:https";
import type { AddressInfo, LookupFunction } from "node:net";
import { it } from "node:test";
import { createAddressCheckedAgent, isPublicAddress, safeFetch } from "../src/agent/tools/safe-fetch.ts";

// Public hostname strings are never resolved externally. Only the owned
// loopback listeners below are contacted, via this deterministic lookup.
//
// El lookup responde de forma ASÍNCRONA, como todo resolvedor real (dns.lookup nunca llama a su callback de forma síncrona).
// Con un callback síncrono, en Node 24.14 un socket al que undici le aplica setNoDelay/setKeepAlive antes de conectar se
// queda con `socket.remoteAddress` vacío (comprobado con net.connect a secas, sin undici ni este código); el control del peer
// falla entonces cerrado y se rechaza TODA conexión, también las permitidas. No afecta a producción: con el lookup por defecto
// el peer llega relleno (comprobado en Node 24.14.1 y en el Node de Electron 44). `autoSelectFamily: false` no cambia nada.
// Cada prueba comprueba además que el peer llegó relleno cuando se permitió, para que no pueda pasar por rechazo.
function lookup(next: () => string): LookupFunction {
	return (_hostname, options, callback) => {
		const address = next(), family = address.includes(":") ? 6 : 4;
		process.nextTick(() => {
			if (options.all) callback(null, [{ address, family }]);
			else callback(null, address, family);
		});
	};
}

/** Un permiso que anota el peer con el que se le consulta. */
function permitiendo(permite: (address: string) => boolean) {
	const peers: string[] = [];
	return { peers, permite: (address: string) => { peers.push(address); return permite(address); } };
}

it("checks a hostname's actual peer again when DNS changes on a new connection", async () => {
	let hits = 0, lookups = 0;
	const server = http.createServer((_request, response) => {
		hits++;
		response.writeHead(200, { Connection: "close" });
		response.end("owned public-policy stand-in");
	});
	await new Promise<void>(resolve => server.listen(0, "::1", resolve));
	const rebound = http.createServer((_request, response) => { hits++; response.end("must not be read"); });
	await new Promise<void>(resolve => rebound.listen((server.address() as AddressInfo).port, "127.0.0.1", resolve));
	const control = permitiendo(address => address === "::1");
	const agent = createAddressCheckedAgent(control.permite, {
		lookup: lookup(() => ++lookups === 1 ? "::1" : "127.0.0.1"),
	});
	try {
		const url = `http://research.invalid:${(server.address() as AddressInfo).port}/`;
		assert.equal(await (await safeFetch(url, {}, agent)).text(), "owned public-policy stand-in");
		assert.deepEqual(control.peers, ["::1"], "el peer real llegó relleno al control: no pasó por rechazo");
		await assert.rejects(safeFetch(url, {}, agent), /refusing to connect/);
		assert.deepEqual(control.peers, ["::1", "127.0.0.1"], "el segundo peer también se vio, y era el reenlazado");
		assert.equal(lookups, 2);
		assert.equal(hits, 1, "second connection must not send an HTTP request");
	} finally {
		await agent.close();
		await Promise.all([server, rebound].map(listener => new Promise<void>((resolve, reject) => listener.close(error => error ? reject(error) : resolve()))));
	}
});

it("HTTPS preserves certificate/SNI validation and refuses a private peer before HTTP dispatch", async () => {
	const cert = readFileSync(new URL("./fixtures/security-tls/cert.pem", import.meta.url));
	const key = readFileSync(new URL("./fixtures/security-tls/key.pem", import.meta.url));
	let hits = 0, handshakes = 0;
	const names: (string | false | null)[] = [];
	const server = https.createServer({ cert, key }, (_request, response) => { hits++; response.end("owned TLS fixture"); });
	server.on("secureConnection", socket => { handshakes++; names.push(socket.servername); });
	server.on("tlsClientError", () => {}); // expected untrusted/name-mismatch controls
	await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
	const options = { ca: cert, lookup: lookup(() => "127.0.0.1") };
	const control = permitiendo(() => true);
	const refused = createAddressCheckedAgent(isPublicAddress, options);
	const allowed = createAddressCheckedAgent(control.permite, options);
	const untrusted = createAddressCheckedAgent(() => true, { lookup: options.lookup });
	try {
		const port = (server.address() as AddressInfo).port;
		await assert.rejects(safeFetch(`https://research.invalid:${port}/`, {}, refused), /refusing to connect/);
		assert.equal(hits, 0);
		assert.equal(await (await safeFetch(`https://research.invalid:${port}/`, {}, allowed)).text(), "owned TLS fixture");
		assert.equal(hits, 1);
		assert.deepEqual(control.peers, ["127.0.0.1"], "el peer real llegó relleno al control: no pasó por rechazo");
		assert.ok(handshakes >= 1, "TLS contact is allowed before the HTTP policy check");
		assert.ok(names.every(name => name === "research.invalid"), "original SNI is retained");
		await assert.rejects(safeFetch(`https://wrong.invalid:${port}/`, {}, allowed), error => {
			assert.equal((error as { cause?: { code?: string } }).cause?.code, "ERR_TLS_CERT_ALTNAME_INVALID");
			return true;
		});
		await assert.rejects(safeFetch(`https://research.invalid:${port}/`, {}, untrusted));
		assert.equal(hits, 1, "untrusted or wrong-name TLS never sends HTTP");
	} finally {
		await Promise.all([refused.close(), allowed.close(), untrusted.close()]);
		await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
	}
});

it("con el lookup por defecto (producción) el peer llega relleno al control y la conexión permitida funciona", async () => {
	let hits = 0;
	const server = http.createServer((_request, response) => { hits++; response.writeHead(200, { Connection: "close" }); response.end("owned"); });
	await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
	const control = permitiendo(() => true);
	const agent = createAddressCheckedAgent(control.permite);
	try {
		const port = (server.address() as AddressInfo).port;
		assert.equal(await (await safeFetch(`http://localhost:${port}/`, {}, agent)).text(), "owned");
		assert.equal(hits, 1);
		assert.ok(control.peers.length >= 1 && control.peers.every(peer => peer !== ""), "remoteAddress no vacío con el resolvedor real");
	} finally {
		await agent.close();
		await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
	}
});
