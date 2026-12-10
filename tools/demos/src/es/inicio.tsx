import { ArrowRight, Box, Calendar, ChevronLeft, ChevronRight, Clock, MessageCircle, NotebookPen, Plus } from 'lucide-react'
import { Btn } from './ui'

/** Inicio (components/estudio/inicio.tsx): columna principal, sin plan ni modelos. */
export function Inicio({ sinModelos = false, creandoPlan = false, objetivo = '', espacio }: { sinModelos?: boolean; creandoPlan?: boolean; objetivo?: string; espacio?: string }) {
  return (
    <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column' }}>
      <div className="au-band" />
      <main style={{ padding: '16px 40px 0', flex: 1, overflow: 'hidden' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 32 }}>
          <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', paddingRight: 0 }}>
            <div>
              <h1 className="t" style={{ margin: 0, fontSize: 32, lineHeight: 1.25 }}>Buenos días</h1>
              <p className="mfg" style={{ margin: '4px 0 0', fontSize: 16 }}>¿Qué vas a aprender hoy?{espacio ? '' : ''}</p>
            </div>
            <div style={{ display: 'inline-flex', alignItems: 'center', height: 36, border: '1px solid var(--border)', borderRadius: 12, padding: '0 6px 0 16px', gap: 0 }}>
              <Calendar size={16} />
              <span className="tnum" style={{ margin: '0 12px 0 8px' }}>Mié, 2 de diciembre</span>
              <span style={{ width: 32, height: 32, display: 'grid', placeItems: 'center', color: 'var(--mfg)' }}><ChevronLeft size={16} /></span>
              <span style={{ width: 32, height: 32, display: 'grid', placeItems: 'center', color: 'var(--mfg)', opacity: .4 }}><ChevronRight size={16} /></span>
            </div>
          </header>

          {sinModelos && (
            <section className="card3" style={{ display: 'flex', alignItems: 'center', gap: 20, padding: '16px 24px' }}>
              <p className="mfg" style={{ margin: 0, flex: 1 }}>El tutor necesita un modelo de IA para responderte.</p>
              <Btn v="out" className="l" data-target="cfg-modelos" style={{ padding: '0 20px' }}>Configura tus modelos</Btn>
            </section>
          )}

          <section className="card3" style={{ padding: 24 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 20 }}>
              <span style={{ width: 56, height: 56, borderRadius: 12, border: '1px solid var(--border)', background: 'var(--bg)', display: 'grid', placeItems: 'center', flex: 'none' }}><Box size={24} /></span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <p className="eyebrow" style={{ margin: 0 }}>Continuar aprendiendo</p>
                <h3 className="t" style={{ margin: '2px 0 0', fontSize: 20, lineHeight: 1.375 }}>No hay nada propuesto ahora</h3>
                <p className="mfg" style={{ margin: '6px 0 0' }}>Crea un plan con tu objetivo y el tutor te propondrá por dónde empezar.</p>
              </div>
              <Btn size="xl" data-target="crear-plan" aria-expanded={creandoPlan}><Plus />Crear plan</Btn>
            </div>
            {creandoPlan && (
              <div style={{ marginTop: 16, display: 'flex', gap: 8, maxWidth: 576 }}>
                <div data-target="objetivo" data-cursor="ibeam" style={{ flex: 1, height: 36, display: 'flex', alignItems: 'center', border: '1px solid var(--border)', borderRadius: 6, background: 'var(--bg)', padding: '0 12px', fontSize: 13, minWidth: 0, ...(objetivo ? { borderColor: 'var(--ring)' } : null) }}>
                  {objetivo === '' ? <span style={{ color: 'color-mix(in srgb, var(--mfg) 70%, transparent)' }}>Objetivo del plan: qué quieres poder hacer al final</span> : <span className="trunc">{objetivo}</span>}
                  {objetivo !== '' && <span style={{ width: 1, height: 16, background: 'var(--fg)', marginLeft: 1, opacity: .7, flex: 'none' }} />}
                </div>
                <Btn v="sec" size="sm" dis={objetivo.trim() === ''} data-target="crear-plan-ok" style={{ border: '1px solid var(--border)' }}>Crear plan</Btn>
              </div>
            )}
          </section>

          <section>
            <h2 className="t" style={{ margin: 0, fontSize: 20, lineHeight: 1.375 }}>Acciones rápidas</h2>
            <div style={{ display: 'flex', gap: 12, marginTop: 16, flexWrap: 'wrap' }}>
              <Btn v="out" className="l"><MessageCircle />Preguntar al tutor</Btn>
              <Btn v="out" className="l"><Plus />Añadir material</Btn>
              <Btn v="out" className="l"><NotebookPen />Nueva nota</Btn>
            </div>
          </section>

          <section style={{ border: '1px solid var(--border)', borderRadius: 16, background: 'var(--bg)', padding: 20 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <h2 className="t" style={{ margin: 0, fontSize: 20, lineHeight: 1.375, display: 'flex', alignItems: 'center', gap: 10 }}><Clock size={20} />Actividad reciente</h2>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>Ver toda la actividad<ArrowRight size={16} /></span>
            </div>
            <p className="mfg" style={{ margin: '12px 0 0', fontSize: 13 }}>Sin actividad registrada hasta este día.</p>
          </section>
        </div>
      </main>
    </div>
  )
}
