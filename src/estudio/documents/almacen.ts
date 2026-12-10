import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { parseEstructura, type EstructuraV1 } from './estructura.ts';

const SHA256 = /^[0-9a-f]{64}$/;

/** A content-addressed artifact of the DI store (`<almacen>/sha256/<hex>`), checked against its hash before use. */
export function readArtifact(almacen: string, sha256: string): Buffer {
  if (!SHA256.test(sha256)) throw new Error(`Huella no válida: ${sha256}`);
  let bytes: Buffer;
  try { bytes = fs.readFileSync(path.join(/*turbopackIgnore: true*/ almacen, 'sha256', sha256)); }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') throw new Error(`El artefacto ${sha256.slice(0, 12)}… no está en el almacén`);
    throw error;
  }
  if (createHash('sha256').update(bytes).digest('hex') !== sha256) throw new Error(`El artefacto ${sha256.slice(0, 12)}… no coincide con su huella`);
  return bytes;
}

/** Stores bytes by their hash, as `di` does (`<almacen>/sha256/<hex>`): never overwritten, written whole or not at all. */
export function writeArtifact(almacen: string, bytes: Buffer): string {
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  const dir = path.join(/*turbopackIgnore: true*/ almacen, 'sha256');
  const target = path.join(/*turbopackIgnore: true*/ dir, sha256);
  fs.mkdirSync(dir, { recursive: true });
  if (!fs.existsSync(target)) {
    const temporary = `${target}.tmp`;
    fs.writeFileSync(temporary, bytes);
    fs.renameSync(temporary, target);
  }
  readArtifact(almacen, sha256);
  return sha256;
}

export function readEstructura(almacen: string, sha256: string): EstructuraV1 {
  return parseEstructura(JSON.parse(readArtifact(almacen, sha256).toString('utf8')));
}
