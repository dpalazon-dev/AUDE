import { Stage, type Act } from '../../kit'
import { Win, Side } from './ui'
import { Inicio } from './inicio'
import { W, H, cursor } from '../stage'

// 1. Primer uso: el cuadro de Windows (electron/primer-uso.cjs), «Preparando
//    Aude…» (electron/primer-arranque.cjs) y la app vacía (Inicio).

type S = { phase: 'dialog' | 'prep' | 'app' }
const initial: S = { phase: 'dialog' }

async function script(a: Act<S>) {
  await a.wait(1500)
  await a.move('usar', { duration: 1100 })
  await a.wait(350)
  await a.click()
  await a.wait(250)
  await a.set({ phase: 'prep' })
  await a.move({ x: 1010, y: 640 }, { duration: 900 })
  await a.wait(2100)
  await a.set({ phase: 'app' })
  await a.wait(1900)
  await a.mark('end')
}

const win = (extra = {}) => ({ fontFamily: '"Segoe UI", system-ui, sans-serif', ...extra })

export default function Scene1() {
  return (
    <Stage width={W} height={H} initial={initial} poster={{ phase: 'app' }} script={script} cursor={cursor({ x: 980, y: 590 })} play="once">
      {(s) => (
        <>
          <div className="desk" />
          <div className="dlgwin" data-show={s.phase === 'dialog'} style={win()}>
            <div className="tbar"><span>Aude: primer uso</span><span className="cl">✕</span></div>
            <div className="mbody">
              <div className="mrow">
                <span className="info">i</span>
                <div>
                  <div className="msg">¿Dónde guardo tus datos de estudio?</div>
                  <div className="det">
                    Se crearán tres carpetas en:<br />
                    Documentos\Aude
                    <ul>
                      <li>datos: conversaciones, unidades y ajustes</li>
                      <li>conocimiento: tu base de conocimiento</li>
                      <li>almacen: los PDF que incorpores</li>
                    </ul>
                    La primera vez, la app descarga de GitHub, en segundo plano, KBOL (unos 15 MB), el formato de tu base de conocimiento. No envía datos tuyos.
                    <br /><br />
                    Podrás cambiar cada carpeta después en:<br />
                    {"%APPDATA%\\Aude\\rutas.json"}
                  </div>
                </div>
              </div>
            </div>
            <div className="mfoot">
              <span className="wb pri" data-target="usar">Usar esta carpeta</span>
              <span className="wb">Elegir otra carpeta…</span>
              <span className="wb">Salir</span>
            </div>
          </div>
          <div className="prep" data-show={s.phase === 'prep'} style={win()}>
            <h1>Preparando Aude…</h1>
            <p>Si es el primer arranque tras instalar, Windows comprueba los archivos nuevos y puede tardar más de lo normal. No hace falta hacer nada.</p>
          </div>
          <div className="appwrap" data-show={s.phase === 'app'}>
            <Win>
              <Side espacio="Todos los espacios" ruta="inicio" planes={[]} />
              <div className="au-main"><Inicio sinModelos /></div>
            </Win>
          </div>
        </>
      )}
    </Stage>
  )
}
