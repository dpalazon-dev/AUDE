import type { CSSProperties, ReactNode } from 'react'
import {
  Bell, BookOpen, Box, Calendar, CalendarDays, ChartLine, Check, ChevronDown, ChevronLeft, ChevronRight, FileText, Home, Layers, Library,
  LibraryBig, Lightbulb, MessageCircle, Minus, Network, PanelLeft, Plus, Search, Settings, Square, X,
} from 'lucide-react'
import '../app.css'

export const ico = { Bell, BookOpen, Box, Calendar, CalendarDays, ChartLine, Check, ChevronDown, ChevronLeft, ChevronRight, FileText, Home, Layers, Library, LibraryBig, Lightbulb, MessageCircle, Network, PanelLeft, Plus, Search, Settings, X }

/** El marco de la ventana: Windows, sin barra de título propia (botones de la ventana arriba a la derecha). */
export function Win({ children, style, className }: { children: ReactNode; style?: CSSProperties; className?: string }) {
  return (
    <div className={`au au-win${className ? ` ${className}` : ''}`} style={style}>
      {children}
      <div className="caption" aria-hidden>
        <span><Minus /></span>
        <span><Square /></span>
        <span><X /></span>
      </div>
    </div>
  )
}

export interface PlanArbol { id: string; objetivo: string; propuesto?: boolean; abierto?: boolean; temas: { titulo: string; activo?: boolean }[] }

export interface SideProps {
  espacio: string
  /** campo de nombre del espacio nuevo (en lugar del selector) */
  editando?: string | null
  campana?: number
  ruta: 'inicio' | 'planes' | 'plan' | 'cuadernos' | 'biblioteca'
  planes?: PlanArbol[] | null
  recomendaciones?: number
}

/** BarraLateral (components/estudio/barra-lateral.tsx), sin plegar, ancho por defecto 256. */
export function Side({ espacio, editando = null, campana = 0, ruta, planes = null, recomendaciones = 0 }: SideProps) {
  const on = (r: SideProps['ruta']) => (ruta === r ? ' on' : '')
  return (
    <aside className="au-side">
      <div className="head">
        {editando !== null ? (
          <div data-target="campo-espacio" data-cursor="ibeam" style={{ height: 48, display: 'flex', alignItems: 'center', border: '1px solid var(--ring)', borderRadius: 6, background: 'var(--bg)', padding: '0 12px', fontSize: 13, boxShadow: '0 0 0 1px var(--ring)' }}>
            {editando === '' ? <span className="mfg">Nombre del espacio nuevo</span> : editando}
            <span style={{ width: 1, height: 16, background: 'var(--fg)', marginLeft: 1, opacity: .7 }} />
          </div>
        ) : (
          <div className="sw">
            <div className="space" data-target="espacio">
              <span className="av">{espacio.charAt(0).toLocaleUpperCase('es')}</span>
              <span className="trunc">{espacio}</span>
              <ChevronDown size={16} style={{ marginLeft: -2, color: 'var(--mfg)' }} />
            </div>
            <div className="ico-btn" data-target="campana" style={{ marginLeft: 'auto' }}><Bell />{campana > 0 && <span className="badge">{campana}</span>}</div>
            <div className="ico-btn m"><PanelLeft /></div>
          </div>
        )}
        <div className="search" data-target="buscar">
          <Search />
          <span>Buscar...</span>
          <span style={{ flex: 'none', color: 'var(--mfg)' }}>Ctrl+K</span>
        </div>
      </div>
      <div className="content">
        <div className={`item${on('inicio')}`}><Home />Inicio</div>
        <div className={`item${on('planes')}`}><Layers />Planes</div>
        {planes !== null && (
          planes.length === 0 ? (
            <p className="vacio" style={{ margin: '0', padding: '6px 36px', color: 'var(--mfg)' }}>Aún no hay planes.</p>
          ) : (
            <ul className="tree">
              {planes.map((p) => (
                <li key={p.id} className="plan">
                  <div className={`item${ruta === 'plan' ? ' on' : ''}`}><span className="sp" /><span className="trunc" style={p.propuesto ? { fontStyle: 'italic', color: 'var(--mfg)' } : undefined}>{p.objetivo}</span></div>
                  <ChevronDown className="chev" />
                  {p.abierto !== false && (
                    <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
                      {p.temas.map((t) => (
                        <li key={t.titulo}><div className={`item tema${t.activo ? ' on' : ''}`}><FileText /><span className="trunc">{t.titulo}</span></div></li>
                      ))}
                      {p.temas.length === 0 && <li className="vacio" style={{ padding: '6px 12px', color: 'var(--mfg)' }}>Sin temas todavía.</li>}
                    </ul>
                  )}
                </li>
              ))}
            </ul>
          )
        )}
        <div className={`item${on('biblioteca')}`}><LibraryBig />Biblioteca</div>
        <div className={`item${on('cuadernos')}`} data-target="nav-cuadernos"><Calendar />Cuadernos</div>
        <div className="item"><MessageCircle />Conversaciones</div>
        <div className="item"><Network />Conocimiento</div>
        <div className="item"><ChartLine />Progreso</div>
        <div className="item"><Lightbulb />Recomendaciones{recomendaciones > 0 && <span className="pill">{recomendaciones}</span>}</div>
        <div className="fav">
          <div className="hd">Favoritos<ChevronDown size={16} style={{ transform: 'rotate(180deg)' }} /></div>
          <p>Marca planes con la estrella para tenerlos aquí.</p>
        </div>
      </div>
      <div className="foot"><div className="item"><Settings />Ajustes</div></div>
    </aside>
  )
}

export function Btn({ children, v = 'def', size, dis, className, ...rest }: { children: ReactNode; v?: 'def' | 'out' | 'sec' | 'gho'; size?: 'xl' | 'l' | 'sm' | 'xs'; dis?: boolean; className?: string; [k: string]: unknown }) {
  const cls = ['btn', v === 'out' ? 'out' : v === 'sec' ? 'sec' : v === 'gho' ? 'gho' : '', size ?? '', dis ? 'dis' : '', className ?? ''].filter(Boolean).join(' ')
  return <div className={cls} {...(rest as object)}>{children}</div>
}

export const Mi = ({ children, on }: { children: ReactNode; on?: boolean }) => <div className="mi" data-on={on}>{children}</div>
