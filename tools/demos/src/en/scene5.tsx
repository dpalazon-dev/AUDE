import { MessageSquare } from 'lucide-react'
import { Collapse, Stage, type Act } from '../../kit'
import { Win, Btn } from './ui'
import { W, H, cursor } from '../stage'

// 5. Un intento (components/estudio/intento.tsx), sin barra lateral: confianza
//    declarada, respuesta sin fuente, contraste con la referencia y valoración.

type S = {
  view: 'conf' | 'resp' | 'frozen'
  conf: number
  espera: string
  texto: string
  estado: 'abierto' | 'terminado' | 'valorado'
  mensaje: string
}
const initial: S = { view: 'conf', conf: 50, espera: '', texto: '', estado: 'abierto', mensaje: '' }

const TITULO = 'Operant conditioning'
const TAREA = 'Explain what negative reinforcement is and give an example.'
const RESPUESTA = 'Removing something unpleasant when the behavior occurs, like switching off a blaring alarm.'
const REFERENCIA = 'Removing an aversive stimulus after a behavior, which increases how often it occurs. Example: a painkiller relieves a headache, so you take it again.'
const PASOS = ['Confidence', 'Answer', 'Contrast', 'Rating']
const FIDELIDAD = ['I did not have it', 'Major errors', 'Incomplete', 'Complete']

async function script(a: Act<S>) {
  await a.wait(600)
  const th = a.rect('thumb')
  const tr = a.rect('track')
  await a.move({ x: th.x + th.width / 2, y: th.y + th.height / 2 }, { duration: 1000 })
  await a.wait(200)
  const to = { x: tr.x + tr.width * 0.7, y: th.y + th.height / 2 }
  await a.drag(to, (at) => a.put({ conf: Math.round(Math.min(100, Math.max(0, ((at.x - tr.x) / tr.width) * 100)) / 5) * 5 }), { duration: 900 })
  await a.set({ conf: 70 })
  await a.wait(450)
  await a.move('empezar', { duration: 800 })
  await a.wait(150)
  await a.click()
  await a.set({ espera: 'The model is preparing the task…' })
  await a.wait(1300)
  await a.set({ espera: '', view: 'resp' })
  await a.wait(500)
  await a.move('caja', { duration: 800 })
  await a.click()
  await a.type('texto', RESPUESTA, { interval: 34 })
  await a.wait(600)
  await a.move('terminar', { duration: 900 })
  await a.wait(150)
  await a.click()
  await a.set({ mensaje: 'Answer finished; it can no longer be changed. The model is preparing the contrast…', estado: 'terminado' })
  await a.wait(1500)
  await a.set({ mensaje: '', view: 'frozen' })
  await a.move({ x: 1000, y: 640 }, { duration: 900 })
  await a.wait(2300)
  await a.move('incompleto', { duration: 900 })
  await a.wait(200)
  await a.click()
  await a.set({ estado: 'valorado' })
  await a.move({ x: 1040, y: 650 }, { duration: 900 })
  await a.wait(2100)
  await a.mark('end')
}

const Pasos = ({ actual }: { actual: number }) => (
  <ol style={{ display: 'flex', gap: 16, fontSize: 12, margin: 0, padding: 0, listStyle: 'none' }}>
    {PASOS.map((p, i) => (
      <li key={p} style={{ display: 'flex', alignItems: 'center', gap: 6, color: i === actual ? 'var(--fg)' : 'var(--mfg)' }}>
        <span style={{ width: 6, height: 6, borderRadius: 99, background: i < actual ? 'var(--primary)' : i === actual ? 'var(--fg)' : 'var(--border)' }} />{p}
      </li>
    ))}
  </ol>
)
const Etq = ({ children }: { children: string }) => <h2 className="etq" style={{ margin: '0 0 8px' }}>{children}</h2>

export default function Scene5() {
  return (
    <Stage width={W} height={H} initial={initial} poster={{ ...initial, view: 'frozen', conf: 70, texto: RESPUESTA, estado: 'valorado' }} script={script} cursor={cursor({ x: 1050, y: 640 })} play="once">
      {(s) => {
        const paso = s.view === 'conf' ? 0 : s.estado === 'abierto' ? 1 : s.estado === 'terminado' ? 3 : 4
        return (
          <Win>
            <div className="au-main" style={{ background: 'var(--bg)' }}>
              <main style={{ width: 768, padding: '56px 24px 0', margin: '0 auto', position: 'relative', height: '100%' }}>
                <header style={{ display: 'flex', alignItems: 'center', gap: 24 }}>
                  <p style={{ margin: 0, flex: 1, fontSize: 13, color: 'var(--mfg)' }}>Practice: <span style={{ color: 'var(--fg)' }}>{TITULO}</span></p>
                  <Btn v="gho" size="sm">{s.estado === 'valorado' ? 'Back to the unit' : s.view === 'conf' ? 'Back to the unit' : 'Leave and continue later'}</Btn>
                </header>
                <div style={{ marginTop: 16 }}><Pasos actual={paso} /></div>

                <div className="fade" data-show={s.view === 'conf'} style={{ position: 'absolute', left: 24, right: 24, top: 120 }}>
                  <h1 className="t" style={{ margin: '40px 0 0', fontSize: 30, lineHeight: 1.25 }}>How confident are you that you can recall it without looking?</h1>
                  <p className="mfg" style={{ margin: '8px 0 0', fontSize: 13 }}>State it before seeing the task: afterwards it is compared with what you really remember.</p>
                  <div style={{ marginTop: 32, display: 'flex', alignItems: 'center', gap: 12, fontSize: 13 }}>
                    <span className="mfg" style={{ fontSize: 12 }}>Not at all</span>
                    <div data-target="track" style={{ position: 'relative', flex: 1, height: 16 }}>
                      <div style={{ position: 'absolute', left: 0, right: 0, top: 6, height: 4, borderRadius: 99, background: 'var(--border)' }} />
                      <div style={{ position: 'absolute', left: 0, top: 6, height: 4, borderRadius: 99, background: 'var(--primary)', width: `${s.conf}%` }} />
                      <div data-target="thumb" data-cursor="grab" style={{ position: 'absolute', top: 0, left: `calc(${s.conf}% - 8px)`, width: 16, height: 16, borderRadius: 99, background: 'var(--primary)' }} />
                    </div>
                    <span className="mfg" style={{ fontSize: 12 }}>Sure</span>
                    <output className="tnum" style={{ width: 56, textAlign: 'right' }}>{s.conf} %</output>
                  </div>
                  <div style={{ marginTop: 32, display: 'flex', alignItems: 'center', gap: 12 }}>
                    <Btn data-target="empezar" dis={!!s.espera} style={{ borderRadius: 6 }}>Start</Btn>
                    {s.espera && <p className="mfg" style={{ margin: 0, fontSize: 13 }}>{s.espera}</p>}
                  </div>
                </div>

                <div className="fade" data-show={s.view === 'resp'} style={{ position: 'absolute', left: 24, right: 24, top: 120 }}>
                  <section style={{ marginTop: 40 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: 'var(--mfg)' }}>
                      <span style={{ border: '1px solid var(--border)', borderRadius: 6, padding: '2px 6px', fontSize: 12 }}>Guided question</span>
                      <span>Stated confidence: {s.conf}</span>
                    </div>
                    <p style={{ margin: '16px 0 0', fontSize: 18, lineHeight: 1.7 }}>{TAREA}</p>
                  </section>
                  <div data-target="caja" data-cursor="ibeam" style={{ marginTop: 24, minHeight: 288, border: '1px solid var(--border)', borderRadius: 12, background: 'var(--bg)', padding: '12px 16px', fontSize: 17, lineHeight: 1.6, ...(s.texto && s.estado === 'abierto' ? { boxShadow: '0 0 0 2px var(--ring)' } : null) }}>
                    {s.texto === '' ? <span style={{ color: 'color-mix(in srgb, var(--mfg) 60%, transparent)' }}>Write your answer without looking at any source.</span> : s.texto}
                    {s.estado === 'abierto' && s.texto !== '' && <span style={{ display: 'inline-block', width: 1, height: 20, marginLeft: 1, verticalAlign: -4, background: 'var(--fg)', opacity: .7 }} />}
                  </div>
                  <div style={{ marginTop: 12, display: 'flex', alignItems: 'center', gap: 8 }}>
                    <Btn data-target="terminar" dis={!!s.mensaje} style={{ borderRadius: 6 }}>Finish and compare</Btn>
                    <Btn v="out" style={{ borderRadius: 6 }} dis={!!s.mensaje}>I need a hint</Btn>
                    <Btn v="gho" style={{ borderRadius: 6 }} dis={!!s.mensaje}>I give up: show the reference</Btn>
                    <Btn v="gho" style={{ borderRadius: 6 }} dis={!!s.mensaje}>Abandon</Btn>
                    <span className="mfg" style={{ marginLeft: 'auto', fontSize: 12 }}>Saved</span>
                  </div>
                  <p className="mfg" style={{ margin: '8px 0 0', fontSize: 12 }}>Once you finish, the answer is locked: you will not be able to change it.</p>
                  {s.mensaje && <p className="mfg" style={{ margin: '16px 0 0', fontSize: 13 }}>{s.mensaje}</p>}
                </div>

                <div className="fade" data-show={s.view === 'frozen'} style={{ position: 'absolute', left: 24, right: 24, top: 120 }}>
                  <section style={{ marginTop: 40 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: 'var(--mfg)' }}>
                      <span style={{ border: '1px solid var(--border)', borderRadius: 6, padding: '2px 6px', fontSize: 12 }}>Guided question</span>
                      <span>Stated confidence: {s.conf}</span>
                    </div>
                    <p style={{ margin: '16px 0 0', fontSize: 18, lineHeight: 1.7 }}>{TAREA}</p>
                  </section>
                  <div style={{ marginTop: 32, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 24 }}>
                    <div>
                      <Etq>Your answer</Etq>
                      <div style={{ border: '1px solid var(--border)', borderRadius: 12, padding: '12px 16px', fontSize: 14, lineHeight: 1.7 }}>{RESPUESTA}</div>
                    </div>
                    <div>
                      <Etq>Reference</Etq>
                      <div style={{ fontSize: 14, lineHeight: 1.7 }}>{REFERENCIA}</div>
                    </div>
                  </div>
                  <section style={{ marginTop: 32 }}>
                    <Etq>Model contrast</Etq>
                    <p style={{ margin: 0, fontSize: 13, fontWeight: 500 }}>Incomplete: accuracy error.</p>
                    <p style={{ margin: '4px 0 0', fontSize: 14, lineHeight: 1.7 }}>You describe well what is removed, but you don't say that the behavior increases.</p>
                  </section>
                  <Collapse open={s.estado !== 'valorado'}>
                    <section style={{ marginTop: 32, display: 'flex', flexDirection: 'column', gap: 16 }}>
                      <Etq>Your rating</Etq>
                      <label style={{ display: 'grid', gap: 4, maxWidth: 320, fontSize: 12, color: 'var(--mfg)', marginTop: -8 }}>
                        Type of error
                        <span style={{ height: 36, display: 'flex', alignItems: 'center', justifyContent: 'space-between', border: '1px solid var(--border)', borderRadius: 6, background: 'var(--bg)', padding: '0 8px', fontSize: 13, color: 'var(--fg)' }}>Accuracy<span style={{ color: 'var(--mfg)', fontSize: 11 }}>▾</span></span>
                      </label>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
                        <span style={{ marginRight: 4 }}>Compared with the reference, your answer:</span>
                        {FIDELIDAD.map((f, i) => <Btn key={f} v="out" size="sm" data-target={i === 2 ? 'incompleto' : undefined} style={{ borderRadius: 6 }}>{f}</Btn>)}
                      </div>
                    </section>
                  </Collapse>
                  <Collapse open={s.estado === 'valorado'}>
                    <p style={{ margin: '32px 0 0', fontSize: 13 }}>Your rating: Incomplete: accuracy error.</p>
                  </Collapse>
                  <div style={{ marginTop: 32, display: 'flex' }}>
                    <span style={{ overflow: 'hidden', maxWidth: s.estado === 'valorado' ? 220 : 0, marginRight: s.estado === 'valorado' ? 8 : 0, opacity: s.estado === 'valorado' ? 1 : 0, transition: 'max-width .35s ease, margin-right .35s ease, opacity .3s ease .1s' }}><Btn style={{ borderRadius: 6 }}>Back to the unit</Btn></span>
                    <Btn v="out" style={{ borderRadius: 6 }}><MessageSquare />Discuss with the tutor</Btn>
                  </div>
                </div>
              </main>
            </div>
          </Win>
        )
      }}
    </Stage>
  )
}
