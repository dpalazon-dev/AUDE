import { Lightbulb, MessageCircleQuestion, MessageSquare, PenLine, Users, X } from 'lucide-react'
import { Collapse, Stage, type Act } from '../../kit'
import { Win, Side, Btn } from './ui'
import { W, H, cursor } from '../stage'

// 4. Un cuaderno (components/estudio/editor-cuadernos.tsx): seleccionar una
//    frase, la barra «Pregúntame» (margen-cuaderno.tsx), la pregunta del tutor
//    en el margen y la oferta de una pregunta de recuperación
//    (a2ui/oferta-del-margen-vista.tsx) que entra en la página al aceptarla.

const P1 = 'In operant conditioning, consequences change how often a behavior occurs. Negative reinforcement reduces the behavior because it adds something unpleasant.'
const P2 = 'Punishment, by contrast, lowers the probability of the behavior that precedes it.'
const INI = P1.indexOf('Negative reinforcement')
const INI_FIN = INI + 2 // «Ne»
const FIN_INI = P1.indexOf('unpleasant.')
const FRASE = [INI, P1.length] as const

const RESPUESTA = 'If negative reinforcement reduced the behavior, how would it differ from punishment? Think about what is removed and what happens to the behavior afterwards.'
const PREGUNTA = 'What happens to a behavior after negative reinforcement?'
const RESP_PROP = 'It increases, because something aversive is removed.'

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
              espacio="Psychology"
              ruta="cuadernos"
              planes={[{ id: 'p', objetivo: 'Explain behavior using operant conditioning', temas: [{ titulo: 'Classical conditioning' }, { titulo: 'Operant conditioning' }, { titulo: 'Reinforcement and punishment' }] }]}
            />
            <div className="au-main nb" style={{ ['--tm' as string]: 'color-mix(in oklab, #24557f 60%, #12161d)' }}>
              <div className="nb-grid">
                <div className="nb-text">
                  <div style={{ display: 'flex', alignItems: 'center', fontSize: 13 }}>
                    <span className="mfg">Notebooks</span>
                    <span className="mfg" style={{ marginLeft: 'auto', fontSize: 12, paddingRight: 0 }}>Saved</span>
                  </div>
                  <h1 className="t" style={{ margin: '48px 0 0', fontSize: 32, lineHeight: 1.25 }}>Operant conditioning</h1>
                  <div style={{ marginTop: 40 }}>
                    <Parrafo sel={s.sel} marcada={s.marcada} />
                    <Collapse open={s.bloque} reveal="drop">
                      <div className="tarjeta">
                        <p className="etq">Retrieval question</p>
                        <div className="campo"><span>Question</span><p className="prosa" style={{ margin: 0 }}>{PREGUNTA}</p></div>
                        <div className="campo"><span>Your answer</span><p className="prosa" style={{ margin: 0 }}>{RESP_PROP}</p></div>
                        <div><Btn v="sec" size="sm" style={{ border: '1px solid var(--border)' }}>Practice</Btn></div>
                      </div>
                    </Collapse>
                    <p className="prosa" style={{ marginTop: 4 }}>{P2}</p>
                  </div>
                </div>
                <div className="nb-margen">
                  <div className="mcard fade" data-show={s.card !== 'no'} style={{ top: s.bloque ? 147 : 147 }}>
                    <header><span>Tutor: question</span><X size={14} style={{ marginLeft: 'auto', opacity: .6 }} /></header>
                    {s.card === 'pensando' ? <p className="mfg pulse" style={{ margin: '4px 0 0' }}>Thinking…</p> : <p style={{ margin: '4px 0 0' }}>{s.msg}</p>}
                    <Collapse open={s.oferta && !s.aceptada}>
                      <section className="oferta" style={{ marginTop: 10 }}>
                        <p className="etq" style={{ margin: 0 }}>Suggests a question</p>
                        <p style={{ margin: 0, fontWeight: 500 }}>{PREGUNTA}</p>
                        <p className="mfg" style={{ margin: 0, fontSize: 12 }}>Suggested answer, you edit it: {RESP_PROP}</p>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                          <Btn size="xs" data-target="anadir" style={{ fontSize: 12 }}>Add to the page</Btn>
                          <span className="link" style={{ fontSize: 12 }}>Discard</span>
                        </div>
                      </section>
                    </Collapse>
                    <Collapse open={s.aceptada}>
                      <p className="mfg" style={{ margin: '10px 0 0', fontSize: 12, lineHeight: '16px' }}>Question added after the paragraph</p>
                    </Collapse>
                    <span className="mfg" style={{ marginTop: 6, display: 'inline-flex', alignItems: 'center', gap: 6, height: 24, fontSize: 12 }}><MessageSquare size={14} />Reply</span>
                  </div>
                </div>
              </div>
              <div className="barra rise" data-show={s.barra} style={{ left: s.bx, top: s.by }}>
                <div style={{ display: 'flex', gap: 2 }}>
                  <span className="bb" data-target="preg"><MessageCircleQuestion />Ask me</span>
                  <span className="bb"><Lightbulb />Explain it</span>
                  <span className="bb"><PenLine />Draw it</span>
                </div>
                <span className="bb mfg"><Users />Ask…</span>
              </div>
            </div>
          </Win>
        )
      }}
    </Stage>
  )
}
