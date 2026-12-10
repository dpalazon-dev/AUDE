import { BookOpen, Calendar, CalendarDays, ChartLine, ChevronDown, FileText, Layers, List, MoreHorizontal, Play, Plus, Settings } from 'lucide-react'
import { Btn } from './ui'

export interface Tema { titulo: string; linea?: string }

/** Página de un plan (components/estudio/plan.tsx): cabecera, pestañas e itinerario. */
export function PlanPage({ objetivo, temas, visibles }: { objetivo: string; temas: Tema[]; visibles: number }) {
  const total = temas.length
  return (
    <div style={{ position: 'absolute', inset: 0 }}>
      <div className="au-band" style={{ height: 64, alignItems: 'flex-start', paddingLeft: 32, paddingTop: 20 }}>
        <nav style={{ paddingTop: 8, display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: 'var(--mfg)', minWidth: 0 }}>
          <span>Planes</span><span style={{ opacity: .8 }}>›</span><span className="trunc" style={{ color: 'var(--fg)' }}>{objetivo}</span>
        </nav>
      </div>
      <article style={{ padding: '12px 32px 0' }}>
        <header>
          <p style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 12, color: 'color-mix(in srgb, var(--fg) 80%, transparent)' }}>
            <Layers size={24} strokeWidth={1.5} />Plan de aprendizaje
          </p>
          <h1 className="t" style={{ margin: '4px 0 0', fontSize: 32, lineHeight: 1.15 }}>{objetivo}</h1>
          <div style={{ marginTop: 24, display: 'flex', alignItems: 'flex-start', gap: 32 }}>
            <div style={{ flex: 1, paddingTop: 12 }}>
              <div style={{ height: 10, borderRadius: 99, background: 'var(--f10)' }} />
              <p className="mfg" style={{ margin: '10px 0 0' }}>{total === 0 ? 'Sin elementos' : `0 de ${total} elementos completados`}</p>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <Btn style={{ borderRadius: 10, padding: '0 24px', fontSize: 14 }}><Play size={16} fill="currentColor" />Continuar</Btn>
              <Btn v="out" style={{ width: 36, padding: 0, borderRadius: 10 }}><MoreHorizontal /></Btn>
            </div>
          </div>
        </header>
        <div style={{ marginTop: 28, display: 'flex', gap: 12, boxShadow: 'inset 0 -1px 0 0 var(--border)' }}>
          {[[List, 'Itinerario'], [Calendar, 'Calendario'], [ChartLine, 'Progreso'], [FileText, 'Recursos'], [Settings, 'Configuración']].map(([Ico, n], i) => {
            const I = Ico as typeof List
            return (
              <span key={n as string} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '16px', fontSize: 16, borderRadius: '6px 6px 0 0', ...(i === 0 ? { fontWeight: 600, boxShadow: 'inset 0 -3px 0 0 var(--fg)' } : { color: 'color-mix(in srgb, var(--fg) 75%, transparent)' }) }}>
                <I size={16} strokeWidth={i === 0 ? 2 : 1.5} />{n as string}
              </span>
            )
          })}
        </div>
        <div style={{ paddingTop: 32 }}>
          <div style={{ display: 'flex', alignItems: 'flex-end', gap: 16 }}>
            <div style={{ marginRight: 'auto' }}>
              <h2 className="t" style={{ margin: 0, fontSize: 20, lineHeight: 1.375 }}>Itinerario de aprendizaje</h2>
              <p className="mfg" style={{ margin: '4px 0 0' }}>Secuencia de temas, tareas e hitos del plan.</p>
            </div>
            <Btn v="out" style={{ borderRadius: 10, padding: '0 16px', fontSize: 14, fontWeight: 400, gap: 10 }}><Plus />Añadir elemento<ChevronDown style={{ color: 'var(--mfg)' }} /></Btn>
          </div>
          {total === 0 || visibles === 0 ? (
            <div style={{ marginTop: 20, display: 'flex', alignItems: 'center', gap: 12, border: '1px dashed var(--border)', borderRadius: 12, padding: '20px 16px', color: 'var(--mfg)', fontSize: 13 }}>
              <p style={{ margin: 0, flex: 1 }}>El plan aún no tiene elementos. Añade el primero o pídeselo al tutor.</p>
              <Btn v="sec" size="sm" style={{ border: '1px solid var(--border)' }}><Plus />Añadir un tema</Btn>
            </div>
          ) : (
            <ol style={{ margin: '20px 0 0', padding: 0, listStyle: 'none', border: '1px solid var(--border)', borderRadius: 14, overflow: 'hidden', background: 'var(--bg)' }}>
              {temas.map((t, i) => (
                <li key={t.titulo} className="rise" data-show={i < visibles} style={{ display: 'flex', alignItems: 'center', gap: 16, minHeight: 56, padding: '12px 16px', borderBottom: i < total - 1 ? '1px solid var(--border)' : 'none' }}>
                  <span style={{ width: 16 }} />
                  <span style={{ width: 24, height: 24, borderRadius: '50%', border: '1.5px solid color-mix(in srgb, var(--fg) 35%, transparent)', background: 'var(--bg)', flex: 'none' }} />
                  <BookOpen size={16} strokeWidth={1.5} style={{ color: 'color-mix(in srgb, var(--fg) 80%, transparent)' }} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 600, lineHeight: 1.375 }}>{t.titulo}</div>
                    <div className="mfg" style={{ marginTop: 2 }}>{t.linea ?? 'Sin empezar'}</div>
                  </div>
                  <span style={{ width: 68, borderRadius: 99, background: 'var(--f06)', padding: '4px 0', textAlign: 'center', color: 'color-mix(in srgb, var(--fg) 80%, transparent)' }}>Tema</span>
                  <span style={{ display: 'flex', alignItems: 'center', gap: 10, width: 128, color: 'var(--mfg)' }}><CalendarDays size={20} strokeWidth={1.5} />—</span>
                  <MoreHorizontal size={16} style={{ color: 'color-mix(in srgb, var(--fg) 70%, transparent)' }} />
                </li>
              ))}
            </ol>
          )}
        </div>
      </article>
    </div>
  )
}
