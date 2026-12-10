import { Check, X } from 'lucide-react'
import { Stage, type Act } from '../../kit'
import { Win, Side, Btn } from './ui'
import { Inicio } from './inicio'
import { PlanPage } from './planpage'
import { W, H, cursor } from '../stage'

// 3. Un espacio nuevo (barra-lateral.tsx), «Crear plan» (inicio.tsx), la página
//    del plan (plan.tsx) y la propuesta del tutor en «Por decidir»
//    (por-decidir.tsx, a2ui/cambio-del-plan-vista.tsx).

type S = {
  space: string
  menu: boolean
  nombre: string | null
  creando: boolean
  objetivo: string
  page: 'inicio' | 'plan'
  planCreado: boolean
  propuesta: boolean
  sheet: boolean
  aplicado: boolean
  filas: number
}
const initial: S = { space: 'Todos los espacios', menu: false, nombre: null, creando: false, objetivo: '', page: 'inicio', planCreado: false, propuesta: false, sheet: false, aplicado: false, filas: 0 }

const OBJETIVO = 'Explicar conductas con el condicionamiento operante'
const TEMAS = [{ titulo: 'Condicionamiento clásico' }, { titulo: 'Condicionamiento operante' }, { titulo: 'Refuerzo y castigo' }]
const CAMBIOS = TEMAS.map((t) => `Añade el tema «${t.titulo}»`)

async function script(a: Act<S>) {
  await a.wait(500)
  await a.move('espacio', { duration: 800 })
  await a.wait(150)
  await a.click()
  await a.set({ menu: true })
  await a.wait(500)
  await a.move('nuevo-espacio', { duration: 600 })
  await a.wait(150)
  await a.click()
  await a.set({ menu: false, nombre: '' })
  await a.wait(350)
  await a.type('nombre', 'Psicología', { interval: 60 })
  await a.wait(350)
  await a.set({ space: 'Psicología', nombre: null })
  await a.wait(350)
  await a.move('crear-plan', { duration: 800 })
  await a.wait(150)
  await a.click()
  await a.set({ creando: true })
  await a.wait(250)
  await a.move('objetivo', { duration: 500 })
  await a.click()
  await a.type('objetivo', OBJETIVO, { interval: 22 })
  await a.wait(250)
  await a.move('crear-plan-ok', { duration: 600 })
  await a.wait(150)
  await a.click()
  await a.set({ page: 'plan', planCreado: true })
  await a.move({ x: 760, y: 560 }, { duration: 700 })
  await a.wait(900)
  await a.set({ propuesta: true })
  await a.wait(400)
  await a.move('campana', { duration: 800 })
  await a.wait(150)
  await a.click()
  await a.set({ sheet: true })
  await a.wait(1500)
  await a.move('aplicar', { duration: 700 })
  await a.wait(150)
  await a.click()
  await a.set({ sheet: false, aplicado: true, propuesta: false })
  await a.wait(400)
  await a.stagger([1, 2, 3], (n) => a.set({ filas: n }), 200)
  await a.move({ x: 880, y: 470 }, { duration: 800 })
  await a.wait(1400)
  await a.mark('end')
}

export default function Scene3() {
  return (
    <Stage width={W} height={H} initial={initial} poster={{ ...initial, space: 'Psicología', page: 'plan', planCreado: true, aplicado: true, filas: 3 }} script={script} cursor={cursor({ x: 980, y: 520 })} play="once">
      {(s) => (
        <Win>
          <Side
            espacio={s.space}
            editando={s.nombre}
            campana={s.propuesta ? 1 : 0}
            ruta={s.page === 'inicio' ? 'inicio' : 'plan'}
            planes={s.planCreado ? [{ id: 'p', objetivo: OBJETIVO, temas: s.aplicado ? TEMAS.slice(0, s.filas) : [] }] : []}
          />
          <div className="au-main">
            <div className="fade" data-show={s.page === 'inicio'} style={{ position: 'absolute', inset: 0 }}>
              <Inicio creandoPlan={s.creando} objetivo={s.objetivo} />
            </div>
            <div className="fade" data-show={s.page === 'plan'} style={{ position: 'absolute', inset: 0 }}>
              <PlanPage objetivo={OBJETIVO} temas={s.aplicado ? TEMAS : []} visibles={s.filas} />
            </div>
          </div>

          <div className="menu fade" data-show={s.menu} style={{ left: 20, top: 62, width: 240 }}>
            <div className="lbl">Espacios</div>
            <div className="mi"><span style={{ flex: 1 }}>Todos</span><Check size={16} /></div>
            <div className="sep" />
            <div className="mi" data-target="nuevo-espacio">Nuevo espacio…</div>
          </div>

          <div className="veil fade" data-show={s.sheet} />
          <div className="sheet" style={{ transform: s.sheet ? 'none' : 'translateX(100%)', transition: 'transform .3s cubic-bezier(.32,.72,0,1)' }}>
            <div className="sh">
              <div>
                <h2 className="t" style={{ fontWeight: 700 }}>Por decidir</h2>
                <p>Nada cambia en tu plan ni en tu base de conocimiento sin que lo confirmes.</p>
              </div>
              <Btn v="gho" style={{ width: 28, height: 28, padding: 0 }}><X /></Btn>
            </div>
            <div style={{ padding: 16 }}>
              <div style={{ border: '1px solid var(--border)', borderRadius: 8, padding: 12, fontSize: 13, display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ fontSize: 12, fontWeight: 500, textTransform: 'uppercase', letterSpacing: '.025em', color: 'var(--mfg)' }}>Cambio del plan: {OBJETIVO}</div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                  {CAMBIOS.map((c) => <p key={c} style={{ margin: 0 }}>{c}</p>)}
                  <p className="mfg" style={{ margin: 0 }}>Parte de lo que ya conoces y llega a lo que quieres poder explicar.</p>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
                  <Btn size="sm" data-target="aplicar">Aplicar</Btn>
                  <span className="link">Descartar</span>
                  <span className="link">Abrir el plan</span>
                </div>
              </div>
            </div>
          </div>
        </Win>
      )}
    </Stage>
  )
}
