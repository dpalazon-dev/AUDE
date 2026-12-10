import { createRoot } from 'react-dom/client'
import type { ComponentType } from 'react'
import { installVirtualClock } from '../kit/clock'
import './frame.css'

// ?scene=1..5 | outro   &mode=gif (900×558) | mp4 (1920×1080, with text)   &lang=es|en   &record=1&fps=30 (virtual clock)
const q = new URLSearchParams(location.search)
if (q.has('record')) installVirtualClock({ fps: Number(q.get('fps') ?? 30) })

const PASOS_ES = [
  { t: 'Elige dónde guardar tus datos', p: 'Ejecuta el instalador; si SmartScreen avisa, elige «Más información → Ejecutar de todas formas». Al abrir la app por primera vez, te pregunta dónde guardar tus datos y crea allí tres carpetas: datos, conocimiento y almacen. Todo queda en tu equipo.' },
  { t: 'Conecta un modelo', p: 'El tutor necesita un modelo de IA. Conecta una suscripción que ya pagas (ChatGPT, GitHub Copilot o Grok) o pega la clave de API de tu proveedor. Después elige un modelo para cada nivel: principal, económico y visión.' },
  { t: 'Crea un espacio y su plan', p: 'Un espacio por materia. Pulsa «Crear plan» y escribe qué quieres poder hacer al final. Las unidades que propone el tutor no entran en el plan hasta que las confirmas en «Por decidir».' },
  { t: 'Escribe con tus palabras', p: 'Selecciona una frase de tu cuaderno y pide al tutor que te pregunte, te lo explique o lo dibuje. Responde al margen, sin tocar tu texto. Lo que propone solo entra en la página si lo aceptas.' },
  { t: 'Practica sin mirar', p: 'Declara tu confianza, responde sin fuentes y termina la respuesta. Después ves la referencia y el contraste del modelo, y valoras tu respuesta. Con esa evidencia se programan tus repasos.' },
]

const PASOS_EN = [
  { t: 'Choose where to keep your data', p: 'Run the installer; if SmartScreen warns you, choose "More info → Run anyway". The first time you open the app, it asks where to store your data and creates three folders there: datos, conocimiento and almacen. Everything stays on your computer.' },
  { t: 'Connect a model', p: 'The tutor needs an AI model. Connect a subscription you already pay for (ChatGPT, GitHub Copilot or Grok) or paste your provider’s API key. Then pick a model for each tier: main, economy and vision.' },
  { t: 'Create a space and its plan', p: 'One space per subject. Click "Create plan" and write what you want to be able to do at the end. The units the tutor proposes do not enter the plan until you confirm them in "To decide".' },
  { t: 'Write in your own words', p: 'Select a sentence in your notebook and ask the tutor to question you, explain it or draw it. Reply in the margin, without touching your text. What it proposes only enters the page if you accept it.' },
  { t: 'Practice without looking', p: 'State your confidence, answer without sources and finish the answer. Then you see the reference and the model’s contrast, and you rate your answer. That evidence schedules your reviews.' },
]
const PASOS = () => (EN ? PASOS_EN : PASOS_ES)
const EN = q.get('lang') === 'en'

const lang = EN ? 'en' : 'es'
// Each language has its own scene folder (src/es, src/en); everything else is shared.
const scenes = import.meta.glob<{ default: ComponentType }>('./{es,en}/scene[1-5].tsx')

async function boot() {
  const scene = q.get('scene') ?? '1'
  const mode = q.get('mode') ?? 'gif'
  const root = createRoot(document.getElementById('root')!)
  if (scene === 'outro') {
    root.render(
      <div className="vid outro" id="slot">
        <div className="outro-in">
          <div className="outro-brand">Aude</div>
          <div className="outro-t">{EN ? "Ready to study" : "Listo para estudiar"}</div>
          <div className="outro-p">{EN ? "Download it for Windows at github.com/dpalazon-dev/AUDE" : "Descárgalo para Windows en github.com/dpalazon-dev/AUDE"}</div>
        </div>
      </div>,
    )
    return
  }
  const { default: Scene } = await scenes[`./${lang}/scene${scene}.tsx`]()
  const n = Number(scene)
  if (mode === 'mp4') {
    root.render(
      <div className="vid" id="slot">
        <div className="vid-text">
          <div className="vid-eyebrow">{EN ? `Step ${n} of 5` : `Paso ${n} de 5`}</div>
          <h1>{PASOS()[n - 1].t}</h1>
          <p>{PASOS()[n - 1].p}</p>
          <div className="vid-bars">{PASOS().map((_, i) => <span key={i} data-on={i < n} />)}</div>
        </div>
        <div className="vid-stage"><Scene /></div>
      </div>,
    )
  } else {
    root.render(<div className="gif" id="slot"><Scene /></div>)
  }
}
void boot()
