import { Lightbulb, MessageCircleQuestion, MessageSquare, PenLine, Users, X } from 'lucide-react'
import { Collapse, Stage, type Act } from '../../kit'
import { Win, Side, Btn } from './ui'
import { W, H, cursor } from '../stage'

// 4. Un cuaderno (components/estudio/editor-cuadernos.tsx): seleccionar una
//    frase, la barra «Pregúntame» (margen-cuaderno.tsx), la pregunta del tutor
//    en el margen y la oferta de una pregunta de recuperación
//    (a2ui/oferta-del-margen-vista.tsx) que entra en la página al aceptarla.

const P1 = 'En el condicionamiento operante, las consecuencias cambian la frecuencia de una conducta. El refuerzo negativo reduce la conducta porque añade algo desagradable.'
const P2 = 'El castigo, en cambio, disminuye la probabilidad de la conducta que lo precede.'
const INI = P1.indexOf('El refuerzo')
const INI_FIN = INI + 2 // «El»
const FIN_INI = P1.indexOf('desagradable.')
const FRASE = [INI, P1.length] as const

const RESPUESTA = 'Si el refuerzo negativo redujera la conducta, ¿en qué se diferenciaría del castigo? Piensa qué se retira y qué pasa después con la conducta.'
const PREGUNTA = '¿Qué le ocurre a una conducta tras un refuerzo negativo?'
const RESP_PROP = 'Aumenta, porque se retira algo aversivo.'

type S = {
  sel: [number, number] | null
  barra: boolean
  marcada: boolean
  card: 'no' | 'pensando' | 'respuesta' | 'atendida'
  msg: string
  oferta: boolean
  aceptada: boolean
  bloque: boolean
  bx: number
  by: number
}
const initial: S = { sel: null, barra: false, marcada: false, card: 'no', msg: '', oferta: false, aceptada: false, bloque: false, bx: 0, by: 0 }

async function script(a: Act<S>) {
  await a.wait(700)
  const ini = a.rect('ini')
  const fin = a.rect('fin')
  const y0 = ini.y + ini.height / 2
  await a.move({ x: ini.x + 2, y: y0 }, { duration: 1100 })
  await a.wait(250)
  await a.drag({ x: fin.x + fin.width, y: fin.y + fin.height / 2 }, (at) => {
    const i = a.caret('p1', at)
    a.put({ sel: [INI, Math.max(INI, i)] })
  }, { duration: 1500 })
  await a.set({ sel: [...FRASE] as [number, number] })
  await a.wait(250)
  await a.set({ barra: true, bx: ini.x - 256 - 6, by: ini.y - 70 })
  await a.wait(750)
  await a.move('preg', { duration: 800 })
  await a.wait(200)
  await a.click()
  await a.set({ barra: false, sel: null, marcada: true, card: 'pensando' })
  await a.move({ x: 700, y: 640 }, { duration: 1000 })
  await a.wait(900)
  await a.set({ card: 'respuesta' })
  await a.type('msg', RESPUESTA, { interval: 16 })
  await a.wait(450)
  await a.set({ oferta: true })
  await a.wait(1500)
  await a.move('anadir', { duration: 800 })
  await a.wait(200)
  await a.click()
  await a.set({ aceptada: true, bloque: true })
  await a.move({ x: 800, y: 660 }, { duration: 900 })
  await a.wait(2200)
  await a.mark('end')
}

/** El párrafo, partido en tramos para pintar la selección, la marca del comentario y los puntos de agarre del cursor. */
function Parrafo({ sel, marcada }: { sel: [number, number] | null; marcada: boolean }) {
  const cuts = [...new Set([0, INI, INI_FIN, FIN_INI, P1.length, ...(sel ? sel : [])])].sort((x, y) => x - y)
  const out = []
  for (let k = 0; k < cuts.length - 1; k++) {
    const [x, y] = [cuts[k], cuts[k + 1]]
    const inSel = !!sel && x >= sel[0] && y <= sel[1]
    const enFrase = x >= INI
    const target = x === INI ? 'ini' : x === FIN_INI ? 'fin' : undefined
    out.push(
      <span
        key={x}
        data-target={target}
        className={`${inSel ? 'seleccion' : ''}${marcada && enFrase && !inSel ? ' marca' : ''}`}
      >{P1.slice(x, y)}</span>,
    )
  }
  return <p data-target="p1" data-cursor="ibeam" className="prosa">{out}</p>
}

export default function Scene4() {
  return (
    <Stage width={W} height={H} initial={initial} poster={{ ...initial, marcada: true, card: 'respuesta', msg: RESPUESTA, oferta: true, aceptada: true, bloque: true }} script={script} cursor={cursor({ x: 1000, y: 600 })} play="once">
      {(s) => {
        const ini = s.sel ? s.sel[0] : INI
        void ini
        return (
          <Win>
            <Side
              espacio="Psicología"
              ruta="cuadernos"
              planes={[{ id: 'p', objetivo: 'Explicar conductas con el condicionamiento operante', temas: [{ titulo: 'Condicionamiento clásico' }, { titulo: 'Condicionamiento operante' }, { titulo: 'Refuerzo y castigo' }] }]}
            />
            <div className="au-main nb" style={{ ['--tm' as string]: 'color-mix(in oklab, #24557f 60%, #12161d)' }}>
              <div className="nb-grid">
                <div className="nb-text">
                  <div style={{ display: 'flex', alignItems: 'center', fontSize: 13 }}>
                    <span className="mfg">Cuadernos</span>
                    <span className="mfg" style={{ marginLeft: 'auto', fontSize: 12, paddingRight: 0 }}>Guardado</span>
                  </div>
                  <h1 className="t" style={{ margin: '48px 0 0', fontSize: 32, lineHeight: 1.25 }}>Condicionamiento operante</h1>
                  <div style={{ marginTop: 40 }}>
                    <Parrafo sel={s.sel} marcada={s.marcada} />
                    <Collapse open={s.bloque} reveal="drop">
                      <div className="tarjeta">
                        <p className="etq">Pregunta de recuperación</p>
                        <div className="campo"><span>Pregunta</span><p className="prosa" style={{ margin: 0 }}>{PREGUNTA}</p></div>
                        <div className="campo"><span>Tu respuesta</span><p className="prosa" style={{ margin: 0 }}>{RESP_PROP}</p></div>
                        <div><Btn v="sec" size="sm" style={{ border: '1px solid var(--border)' }}>Practicar</Btn></div>
                      </div>
                    </Collapse>
                    <p className="prosa" style={{ marginTop: 4 }}>{P2}</p>
                  </div>
                </div>
                <div className="nb-margen">
                  <div className="mcard fade" data-show={s.card !== 'no'} style={{ top: s.bloque ? 147 : 147 }}>
                    <header><span>Tutor: pregunta</span><X size={14} style={{ marginLeft: 'auto', opacity: .6 }} /></header>
                    {s.card === 'pensando' ? <p className="mfg pulse" style={{ margin: '4px 0 0' }}>Pensando…</p> : <p style={{ margin: '4px 0 0' }}>{s.msg}</p>}
                    <Collapse open={s.oferta && !s.aceptada}>
                      <section className="oferta" style={{ marginTop: 10 }}>
                        <p className="etq" style={{ margin: 0 }}>Propone una pregunta</p>
                        <p style={{ margin: 0, fontWeight: 500 }}>{PREGUNTA}</p>
                        <p className="mfg" style={{ margin: 0, fontSize: 12 }}>Respuesta propuesta, la editas tú: {RESP_PROP}</p>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                          <Btn size="xs" data-target="anadir" style={{ fontSize: 12 }}>Añadir a la página</Btn>
                          <span className="link" style={{ fontSize: 12 }}>Descartar</span>
                        </div>
                      </section>
                    </Collapse>
                    <Collapse open={s.aceptada}>
                      <p className="mfg" style={{ margin: '10px 0 0', fontSize: 12, lineHeight: '16px' }}>Pregunta añadida tras el párrafo</p>
                    </Collapse>
                    <span className="mfg" style={{ marginTop: 6, display: 'inline-flex', alignItems: 'center', gap: 6, height: 24, fontSize: 12 }}><MessageSquare size={14} />Responder</span>
                  </div>
                </div>
              </div>
              <div className="barra rise" data-show={s.barra} style={{ left: s.bx, top: s.by }}>
                <div style={{ display: 'flex', gap: 2 }}>
                  <span className="bb" data-target="preg"><MessageCircleQuestion />Pregúntame</span>
                  <span className="bb"><Lightbulb />Explícamelo</span>
                  <span className="bb"><PenLine />Dibújalo</span>
                </div>
                <span className="bb mfg"><Users />Preguntar a…</span>
              </div>
            </div>
          </Win>
        )
      }}
    </Stage>
  )
}
