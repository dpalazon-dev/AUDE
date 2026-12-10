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
            <div className="tbar"><span>Aude: first run</span><span className="cl">✕</span></div>
            <div className="mbody">
              <div className="mrow">
                <span className="info">i</span>
                <div>
                  <div className="msg">Where should I keep your study data?</div>
                  <div className="det">
                    Three folders will be created in:<br />
                    Documents\Aude
                    <ul>
                      <li>datos: conversations, units and settings</li>
                      <li>conocimiento: your knowledge base</li>
                      <li>almacen: the PDFs you add</li>
                    </ul>
                    The first time, the app downloads KBOL (about 15 MB) from GitHub in the background, the format of your knowledge base. It sends none of your data.
                    <br /><br />
                    You can change each folder later in:<br />
                    {"%APPDATA%\\Aude\\rutas.json"}
                  </div>
                </div>
              </div>
            </div>
            <div className="mfoot">
              <span className="wb pri" data-target="usar">Use this folder</span>
              <span className="wb">Choose another folder…</span>
              <span className="wb">Exit</span>
            </div>
          </div>
          <div className="prep" data-show={s.phase === 'prep'} style={win()}>
            <h1>Preparing Aude…</h1>
            <p>If this is the first launch after installing, Windows checks the new files and it may take longer than usual. You do not need to do anything.</p>
          </div>
          <div className="appwrap" data-show={s.phase === 'app'}>
            <Win>
              <Side espacio="All spaces" ruta="inicio" planes={[]} />
              <div className="au-main"><Inicio sinModelos /></div>
            </Win>
          </div>
        </>
      )}
    </Stage>
  )
}
