import { ChevronDown } from 'lucide-react'
import { Stage, type Act } from '../../kit'
import { Win, Side, Btn } from './ui'
import { Inicio } from './inicio'
import { W, H, cursor } from '../stage'

// 2. Conectar un modelo: «Set up your models» (components/setup-dialog.tsx),
//    la conexión de ChatGPT (components/settings/chatgpt-connection.tsx) y un
//    modelo por nivel (components/settings/model-menu.tsx).

type Slot = 'strong' | 'cheap' | 'vision'
type S = {
  dlg: 'closed' | 'keys' | 'pickers'
  acct: 'closed' | 'notice' | 'waiting'
  menu: Slot | null
  swap: boolean
  picks: Record<Slot, string | null>
  levels: Record<Slot, string | null>
  saved: boolean
}
const initial: S = { dlg: 'closed', acct: 'closed', menu: null, swap: false, picks: { strong: null, cheap: null, vision: null }, levels: { strong: null, cheap: null, vision: null }, saved: false }

const MODELOS = [
  { id: 'sol', nombre: 'GPT-6.1 Sol', ref: 'gpt-6.1-sol', ctx: '400K', nivel: 'medium' },
  { id: 'terra', nombre: 'GPT-6.1 Terra', ref: 'gpt-6.1-terra', ctx: '400K', nivel: 'medium' },
  { id: 'luna', nombre: 'GPT-6 Luna', ref: 'gpt-6-luna', ctx: '272K', nivel: 'low' },
]
const nombreDe = (id: string | null) => MODELOS.find((m) => m.id === id)?.nombre ?? null
const SLOTS: { id: Slot; label: string; roster: string }[] = [
  { id: 'strong', label: 'Main', roster: 'The main model for your conversations' },
  { id: 'cheap', label: 'Economy', roster: 'The assistants that research, build demos and grade your work' },
  { id: 'vision', label: 'Vision', roster: 'The assistants that draw and read PDFs' },
]

async function pick(a: Act<S>, slot: Slot, id: string) {
  await a.move(`trig-${slot}`, { duration: 550 })
  await a.wait(100)
  await a.click()
  await a.set({ menu: slot })
  await a.wait(450)
  await a.move(`opt-${slot}-${id}`, { duration: 500 })
  await a.wait(100)
  await a.click()
  const nivel = MODELOS.find((m) => m.id === id)!.nivel
  await a.set((s) => ({ menu: null, swap: false, picks: { ...s.picks, [slot]: id }, levels: { ...s.levels, [slot]: nivel } }))
  await a.wait(250)
}

async function script(a: Act<S>) {
  await a.wait(500)
  await a.move('cfg-modelos', { duration: 900 })
  await a.wait(150)
  await a.click()
  await a.set({ dlg: 'keys' })
  await a.wait(1100)
  await a.move('conectar-chatgpt', { duration: 800 })
  await a.wait(150)
  await a.click()
  await a.set({ acct: 'notice' })
  await a.wait(1400)
  await a.move('continuar', { duration: 700 })
  await a.wait(150)
  await a.click()
  await a.set({ acct: 'waiting' })
  await a.move({ x: 700, y: 620 }, { duration: 800 })
  await a.wait(1100)
  await a.set({ acct: 'closed', swap: true })
  await a.wait(450)
  await a.set({ dlg: 'pickers' })
  await a.set({ swap: false })
  await a.wait(600)
  await pick(a, 'strong', 'sol')
  await pick(a, 'cheap', 'luna')
  await pick(a, 'vision', 'sol')
  await a.wait(300)
  await a.move('guardar', { duration: 600 })
  await a.wait(150)
  await a.click()
  await a.set({ dlg: 'closed', saved: true })
  await a.move({ x: 900, y: 560 }, { duration: 800 })
  await a.wait(1500)
  await a.mark('end')
}

const Sel = ({ children, dis, ...r }: { children: React.ReactNode; dis?: boolean; [k: string]: unknown }) => (
  <div className={`sel${dis ? ' dis' : ''}`} {...(r as object)}>
    <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{children}</span>
    <ChevronDown size={12} className="c" style={{ color: 'var(--mfg)' }} />
  </div>
)

const AVISO = 'Aude is an agent: with a subscription it uses your plan’s agent usage (with ChatGPT, the Codex one), not the chat version’s.'
const NOTICE = 'Aude stores the data and credentials of your ChatGPT account in an unencrypted local file on this computer. When this connection is used, the relevant conversation context, study material and tool results are sent directly to OpenAI. Your ChatGPT plan limits apply; additional credits are authorized and managed in ChatGPT, not in Aude.'

export default function Scene2() {
  return (
    <Stage width={W} height={H} initial={initial} poster={{ ...initial, saved: true }} script={script} cursor={cursor({ x: 960, y: 620 })} play="once">
      {(s) => (
        <Win>
          <Side espacio="All spaces" ruta="inicio" planes={[]} />
          <div className="au-main"><Inicio sinModelos={!s.saved} /></div>

          <div className="backdrop fade" data-show={s.dlg !== 'closed'}>
            <div className="dlg fade" data-show={!s.swap} style={{ overflow: 'visible', width: 640, ...(s.swap ? { transitionDuration: '.2s' } : null) }}>
              <header>
                <h2 className="t">Set up your models</h2>
                <span className="x">✕</span>
              </header>
              {s.dlg === 'keys' ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12, padding: '20px 24px', fontSize: 12 }}>
                  <p className="mfg" style={{ margin: 0 }}>Choose your AI provider and paste its API key. Then you will choose your models.</p>
                  <div style={{ maxWidth: 384 }}><Sel>Choose a provider…</Sel></div>
                  <div style={{ marginTop: 8, borderTop: '1px solid color-mix(in srgb, var(--border) 60%, transparent)', paddingTop: 16 }}>
                    <h3 className="mfg" style={{ margin: '0 0 12px', fontSize: 12, fontWeight: 400 }}>Subscriptions</h3>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                      <p className="mfg" style={{ margin: 0, lineHeight: 1.625 }}>{AVISO}</p>
                      {['ChatGPT', 'GitHub Copilot', 'Grok'].map((n) => (
                        <div key={n} style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                          <span>{n}</span>
                          <Btn v="out" size="xs" data-target={n === 'ChatGPT' ? 'conectar-chatgpt' : undefined}>Connect</Btn>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 16, padding: '20px 24px', fontSize: 12 }}>
                  <p className="mfg" style={{ margin: 0 }}>Choose the model for each tier. All three are required to start a conversation.</p>
                  {SLOTS.map((sl) => (
                    <div key={sl.id} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                      <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}><span style={{ fontSize: 13 }}>{sl.label}</span><span className="nec">required</span></span>
                      <span style={{ color: 'color-mix(in srgb, var(--mfg) 70%, transparent)' }}>{sl.roster}</span>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <div style={{ position: 'relative', flex: 1 }}>
                          <Sel data-target={`trig-${sl.id}`}>{nombreDe(s.picks[sl.id]) ?? 'Choose a model…'}</Sel>
                          <div className="menu fade" data-show={s.menu === sl.id} style={{ left: 0, top: 32, width: 352, padding: 8, borderRadius: 12 }}>
                            <div style={{ height: 28, display: 'flex', alignItems: 'center', border: '1px solid var(--border)', borderRadius: 4, padding: '0 8px', color: 'var(--mfg)', marginBottom: 6 }}>Search models…</div>
                            {MODELOS.map((m) => (
                              <div key={m.id} className="mi" data-target={`opt-${sl.id}-${m.id}`} style={{ flexDirection: 'column', alignItems: 'stretch', gap: 0 }}>
                                <span style={{ display: 'flex', justifyContent: 'space-between' }}><span>{m.nombre}</span><span className="mfg">subscription</span></span>
                                <span className="mfg" style={{ display: 'flex', justifyContent: 'space-between' }}><span>ChatGPT (subscription), {m.ref}</span><span className="tnum">{m.ctx}</span></span>
                              </div>
                            ))}
                          </div>
                        </div>
                        <Sel dis={!s.picks[sl.id]} style={{ width: 96 }}>{s.picks[sl.id] ? s.levels[sl.id] : '—'}</Sel>
                      </div>
                    </div>
                  ))}
                  <div><span className={`btn out${Object.values(s.picks).every(Boolean) ? '' : ' dis'}`} data-target="guardar" style={{ height: 30, borderRadius: 4, padding: '0 12px', fontSize: 12, fontWeight: 400 }}>Save models</span></div>
                </div>
              )}
            </div>
          </div>

          <div className="backdrop fade" data-show={s.acct !== 'closed'} style={{ zIndex: 80 }}>
            <div className="dlg2">
              <h2 style={{ margin: 0, fontSize: 14, fontWeight: 600 }}>ChatGPT</h2>
              <p className="mfg" style={{ margin: '12px 0 0', lineHeight: 1.625 }}>{NOTICE}</p>
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12, marginTop: 16 }}>
                <span className="tgl" style={{ marginTop: 1 }} />
                <span>Allow background use on all ChatGPT accounts<span className="mfg" style={{ display: 'block', marginTop: 4, lineHeight: 1.625 }}>Background work counts toward your ChatGPT plan usage.</span></span>
              </div>
              <div className="mfg" style={{ display: 'flex', gap: 12, marginTop: 12 }}>
                <span style={{ textDecoration: 'underline', textUnderlineOffset: 2 }}>OpenAI privacy</span>
                <span style={{ textDecoration: 'underline', textUnderlineOffset: 2 }}>Manage usage</span>
              </div>
              {s.acct === 'waiting' && <p className="mfg" style={{ margin: '12px 0 0' }}>Waiting for you to sign in in your browser…</p>}
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 16 }}>
                <Btn v="gho" size="sm" style={{ fontSize: 12 }}>Cancel</Btn>
                <Btn v="out" size="sm" dis={s.acct === 'waiting'} data-target="continuar" style={{ fontSize: 12 }}>Continue with ChatGPT</Btn>
              </div>
            </div>
          </div>
        </Win>
      )}
    </Stage>
  )
}
