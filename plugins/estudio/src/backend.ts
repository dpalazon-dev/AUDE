/** Adaptador mínimo: el host de plugins carga Estudio (`src/estudio/`) hasta que el núcleo lo enganche directamente. */
import type { PluginBackendContext } from '../../../src/core/plugins.ts';
import { crearEstudio } from '../../../src/estudio/estudio.ts';
import { publicarEstudio, retirarEstudio } from '../../../src/estudio/registro.ts';

export async function activate(ctx: PluginBackendContext): Promise<() => Promise<void>> {
  const estudio = crearEstudio({
    dataDirectory: ctx.dataDirectory, signal: ctx.signal, inference: ctx.inference, learning: ctx.learning,
    avisar: tema => ctx.events.emit(tema),
  });
  for (const [nombre, operacion] of Object.entries(estudio.operaciones)) ctx.handle(nombre, operacion);
  for (const instrucciones of estudio.instrucciones) ctx.registerInstructions(instrucciones);
  ctx.registerTools({ agents: ['prober', 'teacher'], create: estudio.herramientas });
  ctx.events.on(event => {
    if (event.type === 'chats-changed') estudio.alCambiarChats();
    else if (event.type === 'turn-settled') estudio.alTerminarTurno(event.chatId);
  });
  publicarEstudio(estudio);
  return async () => { retirarEstudio(estudio); estudio.detener(); };
}
