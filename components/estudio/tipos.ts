/** Lo que el armazón lee de las operaciones `planes` y `unidad` del Estudio
 * (`src/estudio/armazon.ts`); el núcleo no importa el código de Estudio. */

export type EstadoGrupo = "hecho" | "pendiente" | "vacio";
export interface CicloUnidad { orientar: EstadoGrupo; exponer: EstadoGrupo; reconstruir: EstadoGrupo; mantener: EstadoGrupo }

export type TipoUnidad = "concepto" | "procedimiento" | "argumento" | "modelo";
export type PracticaUnidad = "recordar" | "reconstruir" | "ejecutar" | "localizar";
export type Tarea = "guiada" | "libre" | "estructural" | "aplicada" | "comparacion" | "transferencia";

export type TipoElemento = "tema" | "tarea" | "hito";
export type EstadoPlan = "propuesto" | "activo" | "archivado";
/** Un elemento de un plan; un tema que quien estudia decidió trabajar lleva su unidad. */
export interface ElementoPlan {
	id: string;
	tipo: TipoElemento;
	titulo: string;
	hecho: boolean;
	/** Solo en un hito con fecha: `AAAA-MM-DD`. */
	fecha: string | null;
	unidad: { id: string; titulo: string; estado: "propuesta" | "activa" | "archivada"; ciclo: CicloUnidad } | null;
}
/** Un cambio del plan que propuso el tutor; `caducado`: por qué ya no se puede aplicar, solo cabe descartarlo. */
export interface CambioPendiente { id: string; descripcion: string[]; motivo: string; caducado: string | null }
export interface PlanLeido {
	id: string;
	revision: number;
	objetivo: string;
	estado: EstadoPlan;
	origen: "tutor" | "manual";
	hechos: number;
	total: number;
	elementos: ElementoPlan[];
	cambios: CambioPendiente[];
}
export interface UnidadSinPlan { id: string; titulo: string; propuesta: boolean; ciclo: CicloUnidad }
/** Los planes vivos del espacio activo (propuestos y activos, el último actualizado primero) y las unidades sin plan. */
export interface LecturaPlanes { planes: PlanLeido[]; sinPlan: UnidadSinPlan[] }

/** Qué hizo el regulador con un intento (`TraceEffect` de `src/estudio/practice/policy.ts`). */
export type EfectoTraza = "practica" | "reaprender" | "intervalo" | "repetir" | "verificar" | "mantenimiento";
/** Una entrada de la traza del regulador (`TraceEntry` de `src/estudio/practice/policy.ts`). */
export interface EntradaTraza {
	attemptId: string;
	at: string;
	/** Fecha local `AAAA-MM-DD` en que se congeló el intento. */
	day: string;
	taskKind: Tarea;
	confidence: number;
	access: 0 | 1 | 2 | 3;
	fidelity: number;
	modelFidelity: number | null;
	failureType: TipoFallo | null;
	/** Verdadero: la valoración que usó el regulador es una Corrección de otra anterior, que se conserva. */
	corrected: boolean;
	/** Falso: el intento fue práctica (hubo exposición a la unidad en las 24 horas previas). */
	eligible: boolean;
	success: boolean;
	effect: EfectoTraza;
	/** Días hasta el repaso que fijó el intento; en una práctica, solo si lo adelantó. */
	days: number | null;
	/** Presente cuando el hito del que depende la unidad acortó el repaso que fijó el intento (`HorizonCut` de `policy.ts`):
	 * el hito, los días que daba la escalera y la fracción del tiempo restante que lo limitó. */
	horizon: { date: string; title: string; from: number; fraction: number } | null;
	nextTaskKind: Tarea;
}

export interface UnidadRequerida { id: string; titulo: string; estado: "propuesta" | "activa" | "archivada" }

export interface LecturaUnidad {
	id: string;
	revision: number;
	titulo: string;
	estado: "propuesta" | "activa" | "archivada";
	/** El espacio de la unidad, o null si no tiene. */
	areaId: string | null;
	/** El plan con un tema enlazado a la unidad, o null si no está en ninguno. */
	plan: { id: string; objetivo: string } | null;
	/** La capacidad y el criterio que sugirió el tutor, pendientes de aceptar o descartar. */
	sugerencia: { capacidad: string; criterio: string } | null;
	capacidad: string;
	criterio: string;
	tipo: TipoUnidad | null;
	practica: PracticaUnidad | null;
	practicaEfectiva: PracticaUnidad;
	etapa: { kind: string; label: string; days: number | null };
	ciclo: CicloUnidad;
	/** «Lo que sabía antes», escrito sin IA en esta página o al pedírselo el sondeador; null si aún no existe. */
	volcado: { texto: string; fecha: string; origen: "pagina" | "sondeo" } | null;
	/** Capturas y última captura salen de los hechos «fuente trabajada» (ADR 0004). */
	fuentes: { path: string; documentoId: string | null; titulo: string; paginas: number | null; localizador: string | null; capturas: number; ultimaCaptura: string | null; reconstruida: boolean }[];
	notas: { cuadernoId: string; cuaderno: string; id: string; simbolo: string | null; texto: string; cita: string; localizador: string }[];
	preguntas: { cuadernoId: string; cuaderno: string; id: string; pregunta: string }[];
	/** Las notas `?` y `⚠` sin resolver de los cuadernos de la unidad, notas de fuente incluidas, de la más antigua a la más reciente (el orden de creación del cuaderno y, dentro, el de la página). Los campos de pasaje van vacíos o a null si la nota no lo es. */
	abiertas: { notebookId: string; blockId: string; symbol: "?" | "⚠"; texto: string; cita: string; fuente: string | null; documentId: string | null; pagina: number | null }[];
	/** Los cuadernos vinculados a la unidad, aunque aún no tengan bloques; del editado más recientemente al más antiguo. */
	cuadernos: { id: string; titulo: string; tipo: "fuente" | "conocimiento" | "sintesis" | "libre"; notas: number; preguntas: number; actualizado: string }[];
	intentos: { id: string; fecha: string; tarea: Tarea; estado: "open" | "frozen" | "graded" | "abandoned"; fidelidad: number | null }[];
	proximoRepaso: string | null;
	/** Lo que el regulador hizo con cada intento valorado, del más reciente al más antiguo (`traza` de `src/estudio/armazon.ts`). */
	traza: EntradaTraza[];
	/** Intentos terminados (congelados o valorados) por tipo de tarea, en el orden de `TASK_KINDS`: actividad, no laguna
	 * (`TaskCoverage` de `src/estudio/practice/actividad.ts`). */
	cobertura: { tarea: Tarea; intentos: number }[];
	/** La ayuda de cada intento terminado, del más reciente al más antiguo (`HelpRecord` de `src/estudio/practice/actividad.ts`):
	 * `pistas` es null si abrió la fuente. */
	ayuda: { attemptId: string; dia: string; tarea: Tarea; pistas: number | null; fuenteAbierta: boolean; trasExposicion: boolean }[];
	/** Con lo que dejó su resumen; `resumenAntiguo` si es anterior a los últimos mensajes. */
	conversaciones: {
		id: string; title: string; updatedAt: string;
		/** Cuándo se abrió; la lectura de la unidad aún no lo envía, y la fecha de la sesión es entonces `updatedAt`. */
		createdAt?: string;
		resumen: { tema: string; abierto: string[]; siguiente: string } | null; resumenAntiguo: boolean; resumenError: string | null;
	}[];
	/** Falta la Capacidad o el Criterio (tras recortar espacios); del estado actual, no se guarda. */
	sinDefinir: boolean;
	/** El Requisito que quien estudia declaró (ADR 0011): lo que conviene trabajar antes. Informa y nunca bloquea. */
	requiere: UnidadRequerida[];
	/** Las unidades que se pueden añadir al Requisito sin cerrar un ciclo. */
	candidatas: UnidadRequerida[];
	/** Las unidades que el tutor propuso añadir al Requisito, pendientes de aceptar o descartar. */
	propuestaRequisito: { requiere: UnidadRequerida[]; motivo: string } | null;
	/** El paso propuesto de la unidad (ADR 0004), o null si no hay ninguno. */
	paso: Paso | null;
}

/** Qué hace un paso propuesto; el armazón decide a dónde lleva (`components/estudio/paso.ts`). */
export type TipoPaso = "decidir" | "definir" | "volcado" | "reconstruir" | "repasar" | "tutor";
export interface Paso { tipo: TipoPaso; accion: string; motivo: string; boton: string }
export interface PasoDeUnidad extends Paso { unitId: string; titulo: string }

/** La lectura `inicio` (`src/estudio/inicio.ts`). */
export interface LecturaInicio {
	paso: PasoDeUnidad | null;
	pasos: PasoDeUnidad[];
	repasos: { unitId: string; titulo: string; tarea: Tarea; intentoId: string | null; fecha: string | null }[];
	proximos: { dia: string; unidades: { unitId: string; titulo: string; tarea: Tarea }[] }[];
	abierto: { chatId: string; titulo: string; fecha: string; abierto: string[]; siguiente: string } | null;
}

/** La lectura `por-decidir` (`src/estudio/inicio.ts`): planes, cambios de planes y sugerencias de capacidad
 * que propuso el tutor en el espacio activo, y borradores de conocimiento sin confirmar, que son de la base, común a
 * todos los espacios. */
export interface LecturaPorDecidir {
	planes: { id: string; revision: number; objetivo: string; elementos: number }[];
	/** `caducado`: por qué ya no se puede aplicar; solo cabe descartarlo. */
	cambios: { id: string; planId: string; objetivo: string; descripcion: string[]; motivo: string; caducado: string | null }[];
	sugerencias: { unitId: string; revision: number; titulo: string; capacidad: string; criterio: string }[];
	borradores: { id: string; tipo: "hecho" | "pregunta" | "sintesis"; resumen: string; origen: "estudiante" | "tutor"; registros: number }[];
}

/** La lectura `agenda` (`src/estudio/agenda.ts`): por día con algo, lo pendiente y lo hecho del espacio. */
export type PendienteAgenda =
	| { tipo: "repaso"; unitId: string; titulo: string; tarea: Tarea; intentoId: string | null; fecha: string | null; vencidoDias: number }
	| { tipo: "paso"; unitId: string; titulo: string; paso: PasoDeUnidad };
export type HechoAgenda =
	| { tipo: "intento"; unitId: string; titulo: string; tarea: Tarea; intentoId: string }
	| { tipo: "volcado" | "fuente-trabajada"; unitId: string; titulo: string }
	| { tipo: "cierre-bloque"; unitId: string; titulo: string; delta?: string }
	| { tipo: "conversacion"; chatId: string; titulo: string; unitId: string | null };
export interface DiaAgenda { dia: string; pendientes: PendienteAgenda[]; hecho: HechoAgenda[] }
export interface LecturaAgenda { hoy: string; desde: string; hasta: string; dias: DiaAgenda[] }

/** La lectura `ritmo` (`src/estudio/ritmo.ts`), del espacio activo; día estudiado es el de la agenda. */
export interface LecturaRitmo {
	hoy: string;
	/** Días estudiados en las últimas 4 semanas, hoy incluido. */
	diasEstudiados: number;
	/** Días estudiados seguidos hasta hoy, o hasta ayer si hoy aún no. */
	racha: number;
	/** Repasos de las últimas 4 semanas y los hechos en su fecha o antes. */
	repasos: { total: number; aTiempo: number };
	/** Intentos valorados por semana, de la más antigua a la que acaba hoy. */
	intentosPorSemana: number[];
	tendencia: "sube" | "baja" | "igual";
	/** Cuánto se hizo cada día, del más antiguo a hoy (365 días). */
	actividad: { dia: string; n: number }[];
}

export type TipoFallo = "acceso" | "precision" | "estructural" | "discriminacion" | "aplicacion" | "transferencia";

/** Un intento como lo devuelven `intento`, `empezar`, `pista` y `autoevaluar`
 * (`src/estudio/practice/attempts.ts`): antes de congelar no trae
 * referencia ni rúbrica, y solo las pistas pedidas. */
export interface IntentoPublico {
	attempt: {
		id: string;
		unitId: string;
		taskKind: Tarea;
		status: "open" | "frozen" | "graded" | "abandoned";
		confidence: number;
		/** 0 a 5 pistas; 6 = fuente abierta, cuenta como no recuperado. */
		cueLevel: number;
		answer: string;
		judgments: { fidelity: number; failureType: TipoFallo | null; rationale: string }[];
		grades: { fidelity: number; use: number | null; failureType: TipoFallo | null }[];
	};
	prompt: string;
	cues: string[];
	reference: string | null;
	rubric: string[] | null;
}

/** La lectura `intento`: el intento, el título de su unidad y si esta sigue sin Capacidad o Criterio (del estado actual
 * de la unidad: mientras sea así, la Rúbrica la dedujo el modelo del título). */
export interface LecturaIntento extends IntentoPublico {
	titulo: string;
	sinDefinir: boolean;
	/** Los registros que la tarea declaró y hoy están retirados o sustituidos (`RegistroSinVigencia` en `src/estudio/kb/vigencia.ts`); derivado, no se guarda. */
	registrosSinVigencia: { id: string; estado: "retirado" | "sustituido"; sustituidoEl: string | null }[];
}

/** Etapas del regulador (`src/estudio/practice/stage.ts`): describen la evidencia, no son un veredicto. */
export type TipoEtapa = "nueva" | "practicada" | "reaprendiendo" | "intervalo" | "mantenimiento" | "fuera";

/** La lectura `progreso` (`progress` en `src/estudio/practice/service.ts`), filtrada por el espacio activo.
 * De cada unidad solo se usa lo que tiene sentido en conjunto; su historial vive en su página. */
export interface LecturaProgreso {
	units: { unitId: string; title: string; stage: { kind: TipoEtapa; label: string; days: number | null }; needsVerification: boolean }[];
	/** Confianza declarada antes de los intentos que cuentan como evidencia frente a recuperar completo y sin ayuda. */
	calibration: { attempts: number; brier: number; meanConfidence: number; successRate: number } | null;
	failures: Partial<Record<TipoFallo, number>>;
}

/** Los peldaños de evidencia del grafo «Conocimiento» (`src/estudio/grafo/servicio.ts`). */
export type Peldano = "capturado" | "producido" | "consolidado";
export type TipoNodoGrafo = "hecho" | "sintesis" | "pregunta" | "entidad";
export type CampoAristaGrafo = "basada_en" | "afecta_a" | "dependencias";
export interface NodoGrafo { id: string; tipo: TipoNodoGrafo; titulo: string; texto: string; citas: string[]; anteriores: string[]; apoyaEn: string[];
	/** «Discutido» (derivado por regla): las preguntas de discrepancia abiertas que afectan al registro, y las que afectaban a un hecho al que sustituye. */
	discutidoPor: string[]; discutidoAntes: string[]; peldano: Peldano;
	/** Las unidades relacionadas con el registro y el cuaderno donde nació: lo que filtra la vista. */
	unidades: string[]; cuadernoId: string | null }
export interface AristaGrafo { desde: string; hacia: string; campo: CampoAristaGrafo }
/** La etapa de una unidad según su práctica (`src/estudio/practice/stage.ts`); la vista redacta el texto. */
/** Espejo de `UnitStage`: el cliente no importa `practice/stage.ts` porque arrastra el regulador, que es código de servidor. */
export interface EtapaUnidad { kind: "nueva" | "practicada" | "reaprendiendo" | "intervalo" | "mantenimiento" | "fuera"; label: string; days: number | null }
export interface EvidenciaUnidad { unidadId: string; titulo: string; registrosAqui: number; etapa: EtapaUnidad; pruebasSinRegistro: number }
export interface AreaLectura {
	id: string; nombre: string; profundidad: number; miembros: string[];
	hijas: AreaLectura[];
	/** Cuenta los `miembros` del área, incluidos los de sus hijas. */
	recuento: Record<Peldano, number>;
	unidades: EvidenciaUnidad[];
}
/** La lectura `kb-grafo`. */
export interface LecturaGrafo { nodos: NodoGrafo[]; aristas: AristaGrafo[]; areas: AreaLectura[] }
/** Una constancia de evidencia de un registro (`src/estudio/grafo/evidencia.ts`). */
export interface PruebaGrafo {
	fecha: string; tipo: "intento" | "reconstruccion" | "volcado"; attemptId?: string; unidadId: string;
	nota: number | null; notaModelo: number | null; pista: number | null; exito: boolean; discrepancia: boolean;
	/** Sobre una versión anterior del registro: se enseña, pero no cuenta para el peldaño. */
	sobreAnterior: boolean;
}
export interface ContextoNacimiento { chatId?: string; cuadernoId?: string; documentoId?: string; unidadId?: string }
/** Un hecho sustituido (`Sustituido` en `src/estudio/grafo/servicio.ts`); `sustituidoEl` es un instante, o null si no se sabe. */
export interface HechoSustituido { id: string; titulo: string; sustituidoEl: string | null }
/** Una pregunta de discrepancia (`PreguntaDiscrepancia` en `src/estudio/grafo/servicio.ts`). */
export interface PreguntaDiscrepancia { id: string; titulo: string }
/** La operación `kb-dependientes` (`Dependientes` en `src/estudio/kb/service.ts`): lo que cita un registro antes de retirarlo. `tipo` es el nombre de la aplicación. */
export interface DependientesRetirada {
	registro: { id: string; tipo: string; titulo: string };
	registros: { id: string; tipo: string; titulo: string }[];
	borradores: { id: string; resumen: string }[];
	/** Las tareas que lo declaran: no bloquean la Retirada ni se tocan. */
	tareas: { id: string; unidadId: string }[];
	retirable: boolean;
}
/** La operación `kb-editable` (`Editable` en `src/estudio/kb/service.ts`): lo que se puede editar de un registro, tal como está. */
export type RegistroEditable =
	| { id: string; tipo: "entidad"; nombre: string; alias: string[]; clase: string }
	| { id: string; tipo: "pregunta" | "sintesis"; titulo: string; texto: string };
/** La operación `kb-nodo`. */
export interface DetalleNodo {
	nodo: Omit<NodoGrafo, "peldano" | "unidades" | "cuadernoId">;
	/** Los hechos a los que este sustituye, y los hechos sustituidos en que se apoya: «sustituido» no dice que sea erróneo, solo que ya no se sostiene. */
	anteriores: HechoSustituido[]; apoyaEn: HechoSustituido[];
	/** «Discutido»: las preguntas de discrepancia abiertas que afectan al registro, y las que afectaban a un hecho al que sustituye (se ofrece retirarlas). */
	discutidoPor: PreguntaDiscrepancia[]; discutidoAntes: PreguntaDiscrepancia[];
	peldano: Peldano; pruebas: PruebaGrafo[]; nacimiento: ContextoNacimiento | null;
	unidades: { id: string; titulo: string }[];
	cita: { documentoId: string; pagina: number } | null;
	siguiente: string | null;
}
