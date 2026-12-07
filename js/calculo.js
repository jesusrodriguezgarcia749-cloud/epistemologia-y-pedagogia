// calculo.js — fuente única de la fórmula de calificación de Epistemología y
// Pedagogía. Tanto mi-progreso.js (vista del alumno) como admin.js (panel
// docente) importan de aquí, para que nunca muestren números distintos.
//
// Esquema (ponderaciones institucionales de ITES, "Criterios para exámenes"):
//   Parcial 1 y Parcial 2: Examen o proyecto 40% + Tareas y/o libretas 25%
//              + Participación 25% + Asistencia 5% + Uniformes 5%
//   Examen Final (escolarizado): Examen o proyecto 80% + Tareas 10%
//              + Participación 5% (actividades de repaso) + Asistencia 5% (una falta la pierde). El 80% se reparte en
//              Examen 40% + Ensayo final 40% ("El quehacer científico de
//              la pedagogía"), que se acumula en tres entregas:
//       Entrega 1: tesis y esquema del ensayo   -> 15 de los 40 puntos
//       Entrega 2: borrador completo           -> 15 de los 40 puntos
//       Entrega final: versión final y defensa -> 10 de los 40 puntos
//
// PARCIAL 1 DEL DOCENTE ANTERIOR: el grupo tuvo otro docente en el primer
//   bloque y el Parcial 1 ya está calificado. Si el alumno tiene capturado
//   el documento externa/p1 = { calificacion (0-10) }, esa calificación es
//   la del Parcial 1 completo y los rubros del parcial no se calculan.
//
// IMPORTANTE -- como se califican las TAREAS:
//   Las tareas NO se promedian sobre lo que el alumno entrego, sino sobre
//   TODAS las tareas del catalogo de ese parcial. Una tarea no entregada
//   cuenta como CERO. Por eso una tarea solo debe agregarse al catalogo
//   cuando ya cuenta para la calificacion.
//
// Estructura de datos esperada en Firestore, por alumno
// (grupos/{grupoId}/alumnos/{alumnoId}/...):
//   - tareas          (coleccion): { parcial, nombre, fecha, calificacion (0-10) }
//   - participaciones (coleccion): { parcial, nombre, fecha, calificacion (0-10) }
//   - asistencias     (coleccion): { parcial, fecha, estado }
//   - uniformes       (documentos 'p1' y 'p2'): { faltas }
//   - examenes        (documentos 'p1', 'p2', 'final'): { calificacion }
//   - externa         (documento 'p1'): { calificacion } -- Parcial 1 del docente anterior
//   - proyecto        (documentos 'entrega1', 'entrega2', 'entregaFinal'): { calificacion }
// Y a nivel de grupo (grupos/{grupoId}/...):
//   - tareas_catalogo (coleccion): { parcial, nombre, fecha }

export const TOPES = {
  p1:    { examen: 40, tareas: 25, participacion: 25, asistencia: 5, uniformes: 5 },
  p2:    { examen: 40, tareas: 25, participacion: 25, asistencia: 5, uniformes: 5 },
  final: { examen: 40, proyecto: 40, tareasParticipacion: 15, asistencia: 5 },
};

export const TOPES_PROYECTO = { entrega1: 15, entrega2: 15, entregaFinal: 10 };

export const NOMBRES_ENTREGA_PROYECTO = {
  entrega1: 'Pienso, luego investigo · Entrega 1 (tesis y esquema)',
  entrega2: 'Pienso, luego investigo · Entrega 2 (borrador completo)',
  entregaFinal: 'Pienso, luego investigo · Entrega final (versión final del ensayo)',
};

// Meta de participaciones por parcial para llegar al tope de 25 pts.
// Meta de participaciones EN CLASE por parcial. En el Parcial 1 (ya cerrado)
// 6 participaciones daban los 25 pts. Desde el Parcial 2 la participación se
// reparte: 10 pts en clase (meta de 4) + 15 pts de actividades de repaso.
export const META_PARTICIPACION = { p1: 6, p2: 4, final: 1 };  // final: una participación por cada clase del bloque final

// Actividades de repaso con valor: temas que cuentan en cada bloque, según
// la planeación. En el Parcial 2 cuentan solo los temas del examen, 4 a 7
// (decisión del docente, nov 2026, para que sea alcanzable: los Temas 1 a 3
// los vio el grupo con la docente anterior y quedan como repaso libre).
// Del Tema 4 basta con terminar sin errores la parte que entra al examen
// (botón «Estudiar solo lo que entra»).
// Un tema cuenta cuando el alumno lo termina sin errores
// (documento alumnos/{id}/actividades/tema-N con completado: true).
export const ACTIVIDADES_PARCIAL = { p2: [4, 5, 6, 7], final: [8, 9, 10] };
export const PARTICIPACION_MIXTA = { clase: 10, actividades: 15 };

// Cierre de las actividades con valor de cada parcial (hora de Campeche).
// Un tema terminado después de esta hora ya no suma a ese parcial.
// Parcial 2: martes 24 de noviembre de 2026, 11:59 p. m. (el examen se movió al martes 24).
export const CIERRE_ACTIVIDADES = { p2: '2026-11-24T23:59:59-06:00' };
export const textoCierre = (p) => CIERRE_ACTIVIDADES[p] ? 'martes 24 de noviembre a las 11:59 p. m.' : '';
export function actividadesAbiertas(p, ahora = Date.now()) {
  return !CIERRE_ACTIVIDADES[p] || ahora <= Date.parse(CIERRE_ACTIVIDADES[p]);
}
function msDeFecha(f) {
  if (!f) return null;
  if (typeof f.toMillis === 'function') return f.toMillis();
  if (typeof f.seconds === 'number') return f.seconds * 1000;
  const n = Date.parse(f); return Number.isNaN(n) ? null : n;
}

// Hasta el examen del Parcial 2 (martes 24 de noviembre de 2026) todo cuenta para el Parcial 2; después, para el Final.
export const FIN_P2_ASIS = '2026-11-24';
export const parcialAsistencia = a => a && a.fecha ? (a.fecha > FIN_P2_ASIS ? 'final' : 'p2') : (a && a.parcial);
export const PESO_CUATRIMESTRE = { p1: 0.25, p2: 0.25, final: 0.50 };

export const NOMBRES_PARCIAL = { p1: 'Parcial 1', p2: 'Parcial 2', final: 'Examen Final' };

// Peso de cada estado sobre el rubro de asistencia.
// La regla del curso es TRES retardos equivalen a UNA falta: por eso cada
// retardo descuenta un tercio de clase (1 - 1/3 = 2/3). Con 0.5 serian dos
// retardos por falta, que era el valor anterior.
const PESO_ASISTENCIA = { presente: 1, justificado: 1, retardo: 2 / 3, falta: 0 };

function promedioCalificaciones(lista) {
  if (!lista || lista.length === 0) return null;
  const suma = lista.reduce((s, x) => s + (Number(x.calificacion) || 0), 0);
  return suma / lista.length;
}

function calcularAsistencia(registros, tope) {
  // Sin listas tomadas no hay faltas que descontar (igual que en uniformes).
  if (!registros || registros.length === 0) return { pts: tope, tope, presentes: 0, total: 0, lista: [] };
  const total = registros.length;
  const suma = registros.reduce((s, r) => s + (PESO_ASISTENCIA[r.estado] ?? 0), 0);
  const lista = [...registros].sort((a, b) => (a.fecha || '').localeCompare(b.fecha || ''));
  return { pts: (suma / total) * tope, tope, presentes: suma, total, lista };
}

function calcularUniformes(datoUniforme, tope) {
  const faltas = datoUniforme ? Number(datoUniforme.faltas) || 0 : 0;
  if (faltas >= 2) return { pts: 0, tope, faltas };
  if (faltas === 1) return { pts: tope / 2, tope, faltas };
  return { pts: tope, tope, faltas };
}

function calcularRubroPromedio(lista, tope) {
  const prom = promedioCalificaciones(lista);
  const pts = prom === null ? 0 : (prom / 10) * tope;
  return { pts, tope, lista: lista || [], promedio: prom };
}

// Tareas: se promedia sobre TODAS las tareas del catalogo del parcial.
// Lo no entregado cuenta como cero. Si todavia no hay catalogo cargado
// (por ejemplo, en una vista que no lo consulto), se cae de regreso al
// promedio simple de lo entregado para no romper nada.
function calcularTareasSobreCatalogo(entregadas, catalogoDelParcial, tope) {
  const lista = entregadas || [];
  const esperadas = catalogoDelParcial || [];

  if (esperadas.length === 0) {
    const base = calcularRubroPromedio(lista, tope);
    return { ...base, esperadas: lista.length, entregadas: lista.length, faltantes: [] };
  }

  // Lo entregado se indexa por el id del documento, que es el mismo id del
  // catalogo (admin.js guarda cada calificacion en .../tareas/{idDeLaTarea}).
  const porId = new Map();
  lista.forEach(t => { if (t && t.id) porId.set(t.id, t); });

  let suma = 0;
  const faltantes = [];
  esperadas.forEach(tarea => {
    const entregada = porId.get(tarea.id);
    if (entregada && entregada.calificacion !== undefined && entregada.calificacion !== null) {
      suma += Number(entregada.calificacion) || 0;
    } else {
      faltantes.push(tarea);
    }
  });

  const promedio = suma / esperadas.length;
  return {
    pts: (promedio / 10) * tope,
    tope,
    lista,
    promedio,
    esperadas: esperadas.length,
    entregadas: esperadas.length - faltantes.length,
    faltantes,
  };
}

function calcularParticipacionConteo(lista, meta, tope) {
  const cantidad = (lista || []).length;
  const efectiva = Math.min(cantidad, meta);
  const pts = meta > 0 ? (efectiva / meta) * tope : 0;
  return { pts, tope, cantidad, meta, lista: lista || [] };
}

// Actividades de repaso: proporción de temas terminados sin errores.
export function calcularActividades(actividades, temas, tope, cierre) {
  const limite = cierre ? Date.parse(cierre) : null;
  const aTiempo = a => { if (!limite) return true; const ms = msDeFecha(a.fecha); return ms === null || ms <= limite; };
  const completados = (temas || []).filter(n => (actividades || []).some(a => Number(a.tema) === n && a.completado && aTiempo(a)));
  const pts = temas && temas.length ? (completados.length / temas.length) * tope : 0;
  return { pts, tope, completados, temas: temas || [] };
}

// Participación mixta (desde el Parcial 2): 10 pts en clase + 15 pts de
// actividades de repaso.
function calcularParticipacionMixta(lista, meta, actividades, temas, cierre) {
  const clase = calcularParticipacionConteo(lista, meta, PARTICIPACION_MIXTA.clase);
  const act = calcularActividades(actividades, temas, PARTICIPACION_MIXTA.actividades, cierre);
  return {
    pts: clase.pts + act.pts,
    tope: PARTICIPACION_MIXTA.clase + PARTICIPACION_MIXTA.actividades,
    cantidad: clase.cantidad, meta: clase.meta, lista: clase.lista,
    clase, actividades: act,
    texto: `${clase.cantidad} de ${clase.meta} en clase · ${act.completados.length} de ${act.temas.length} temas de repaso`,
  };
}

function calcularExamen(dato, tope) {
  const calificacion = dato && dato.calificacion !== undefined && dato.calificacion !== null
    ? Number(dato.calificacion) : null;
  const pts = calificacion === null ? 0 : (calificacion / 10) * tope;
  return { pts, tope, calificacion };
}

function calcularProyecto(datosProyecto) {
  const detalle = {};
  let pts = 0;
  Object.entries(TOPES_PROYECTO).forEach(([entrega, tope]) => {
    const dato = (datosProyecto || {})[entrega];
    const r = calcularExamen(dato, tope);
    detalle[entrega] = r;
    pts += r.pts;
  });
  return { pts, tope: 40, detalle };
}

// ---------------------------------------------------------------------------
// REDONDEO DE CALIFICACIONES (regla de la escuela)
//   - Reprobatoria (menos de 6): siempre baja.        5.9  -> 5
//   - Punto .50 o menos: baja.                         8.5  -> 8
//   - Punto .60 o más: sube.                           8.6  -> 9
//   - Entre .51 y .59 (ej. 9.52): lo decide el DOCENTE, alumno por alumno.
//     Su decisión se guarda en el documento del alumno, campo
//     redondeos.{p1|p2|final|cuatrimestre} = { centesimas, valor }.
//     Si la calificación cambia después, la decisión ya no aplica
//     (no coinciden las centésimas) y vuelve a quedar pendiente.
// Todo se hace en centésimas enteras para evitar errores de decimales.
// ---------------------------------------------------------------------------
export const CLAVES_REDONDEO = ['p1', 'p2', 'final', 'cuatrimestre'];
export const NOMBRES_REDONDEO = { p1: 'Parcial 1', p2: 'Parcial 2', final: 'Examen Final', cuatrimestre: 'Cuatrimestre' };

export function redondearCalificacion(calif, decision) {
  const centesimas = Math.round(Math.max(0, Math.min(10, Number(calif) || 0)) * 100);
  const entero = Math.floor(centesimas / 100);
  const fraccion = centesimas % 100;
  const base = { cruda: centesimas / 100, centesimas, abajo: entero, arriba: Math.min(10, entero + 1), pendiente: false, decidido: false };

  if (centesimas >= 1000) return { ...base, oficial: 10, regla: 'tope' };
  if (entero < 6) return { ...base, oficial: entero, regla: 'reprobatoria' };
  if (fraccion <= 50) return { ...base, oficial: entero, regla: 'baja' };
  if (fraccion >= 60) return { ...base, oficial: entero + 1, regla: 'sube' };

  // Zona de decisión del docente: .51 a .59
  const vale = decision && Number(decision.centesimas) === centesimas
    && (Number(decision.valor) === entero || Number(decision.valor) === entero + 1);
  if (vale) return { ...base, oficial: Number(decision.valor), regla: 'docente', decidido: true };
  return { ...base, oficial: null, regla: 'docente', pendiente: true };
}

// Calificación que se usa para promediar: la redondeada; si todavía está
// pendiente de decisión, la cruda (y se marca como pendiente).
export function valorParaPromediar(calif) {
  return calif.oficial !== null ? calif.oficial : calif.cruda;
}

// Texto corto para mostrar una calificación redondeada.
export function textoCalificacion(calif) {
  if (calif.pendiente) return `${calif.cruda.toFixed(2)} (por decidir)`;
  return String(calif.oficial);
}

// datos = { tareas, participaciones, asistencias, uniformes, examenes,
//           externa, proyecto, catalogoTareas, redondeos }
export function calcularParcial(parcial, datos) {
  const r = calcularParcialBase(parcial, datos);
  r.calif = redondearCalificacion(r.total / 10, (datos.redondeos || {})[parcial]);
  return r;
}

// Tarea marcada como «exento» (falta justificada): no cuenta en el promedio ni como no entregada.
// El documento queda en alumnos/{id}/tareas/{idDeLaTarea} con exento: true y sin calificación.
function quitarExentos(datos) {
  const ex = new Set((datos.tareas || []).filter(t => t && t.exento).map(t => t.id));
  if (!ex.size) return datos;
  return { ...datos, tareas: (datos.tareas || []).filter(t => !ex.has(t.id)), catalogoTareas: (datos.catalogoTareas || []).filter(t => !ex.has(t.id)), exentas: ex };
}
function calcularParcialBase(parcial, datos) {
  datos = quitarExentos(datos || {});
  const tareasDelParcial = (datos.tareas || []).filter(t => t.parcial === parcial);
  const participacionDelParcial = (datos.participaciones || []).filter(p => p.parcial === parcial);
  // La asistencia se asigna al parcial por su FECHA (el selector del panel arrancaba en «Parcial 1»
  // y varias listas del Parcial 2 se guardaron como p1). El Parcial 1 lo calificó la docente anterior.
  const asistenciaDelParcial = (datos.asistencias || []).filter(a => parcialAsistencia(a) === parcial);
  const catalogoDelParcial = (datos.catalogoTareas || []).filter(t => t.parcial === parcial);

  if (parcial === 'final') {
    const tope = TOPES.final;
    // En el Final, Tareas y Participacion comparten un solo rubro de 15 pts:
    // se promedia el resultado de tareas (sobre catalogo) con el de
    // participacion (sobre la meta), para que una tarea no entregada tambien
    // cuente como cero aqui.
    // Desde el 4 de diciembre (decisión del docente): estos 15 puntos salen SOLO de las clases del bloque final,
    // para no volver a castigar tareas o participaciones que ya se calificaron en los parciales.
    // Si el bloque final no tiene tareas en el catálogo, los 15 puntos son solo de participación.
    const todoElCatalogo = (datos.catalogoTareas || []).filter(t => t.parcial === 'final');
    const idsFinal = new Set(todoElCatalogo.map(t => t.id));
    const todasLasTareas = (datos.tareas || []).filter(t => t.parcial === 'final' || idsFinal.has(t.id));
    const rTareas = calcularTareasSobreCatalogo(todasLasTareas, todoElCatalogo, 10);
    const partFinal = (datos.participaciones || []).filter(p => p.parcial === 'final');
    const participacionTotal = partFinal.length;
    const metaTotal = META_PARTICIPACION.final || 1;
    const fraccionClase = Math.min(participacionTotal, metaTotal) / metaTotal;
    // Las actividades de repaso del bloque solo pueden SUBIR la participación, nunca bajarla.
    const actFinal = ACTIVIDADES_PARCIAL.final ? calcularActividades(datos.actividades, ACTIVIDADES_PARCIAL.final, 1) : null;
    // Desde el 7 de diciembre (decisión del docente): Tareas 10 pts, solo las tareas de la clase del bloque final
    // (catálogo del Final), y Participación 5 pts, solo de las actividades de repaso de los temas del bloque.
    const hayTareas = todoElCatalogo.length > 0;
    const fraccionTareas = (rTareas.promedio === null ? 0 : rTareas.promedio) / 10;
    const ptsTareas = (hayTareas ? fraccionTareas : (actFinal ? actFinal.pts : fraccionClase)) * 10;
    const ptsPart = (actFinal ? actFinal.pts : fraccionClase) * 5;
    const tareasParticipacion = {
      pts: ptsTareas + ptsPart,
      tope: tope.tareasParticipacion,
      lista: [...todasLasTareas, ...partFinal],
      tareas: rTareas,
      participacion: { cantidad: participacionTotal, meta: metaTotal },
      actividades: actFinal,
      desglose: { tareas: { pts: ptsTareas, tope: 10 }, participacion: { pts: ptsPart, tope: 5 } },
    };
    const examen = calcularExamen((datos.examenes || {}).final, tope.examen);
    // Asistencia del Final (decisión del docente, 7 de diciembre): solo cuentan las clases del bloque final;
    // con una sola falta sin justificar se pierden los 5 puntos completos.
    const asisBase = calcularAsistencia(asistenciaDelParcial, tope.asistencia);
    const conFalta = asistenciaDelParcial.some(a => a.estado === 'falta');
    const asistencia = conFalta ? { ...asisBase, pts: 0, perdida: true } : asisBase;
    const proyecto = calcularProyecto(datos.proyecto);
    const total = tareasParticipacion.pts + examen.pts + asistencia.pts + proyecto.pts;
    return { parcial, total, examen, tareasParticipacion, asistencia, proyecto };
  }

  const tope = TOPES[parcial];
  const tareas = calcularTareasSobreCatalogo(tareasDelParcial, catalogoDelParcial, tope.tareas);
  const temasAct = ACTIVIDADES_PARCIAL[parcial];
  const participacion = temasAct
    ? calcularParticipacionMixta(participacionDelParcial, META_PARTICIPACION[parcial], datos.actividades, temasAct, CIERRE_ACTIVIDADES[parcial])
    : { ...calcularParticipacionConteo(participacionDelParcial, META_PARTICIPACION[parcial], tope.participacion) };
  if (!participacion.texto) participacion.texto = `${participacion.cantidad} de ${participacion.meta} participaciones`;
  const asistencia = calcularAsistencia(asistenciaDelParcial, tope.asistencia);
  const uniformes = calcularUniformes((datos.uniformes || {})[parcial], tope.uniformes);

  // p1 y p2 tienen la misma estructura.
  const examen = calcularExamen((datos.examenes || {})[parcial], tope.examen);
  const base = { parcial, examen, tareas, participacion, asistencia, uniformes };

  // Parcial 1 calificado por el docente anterior: manda la calificación capturada.
  const ext = parcial === 'p1' ? (datos.externa || {}).p1 : null;
  if (ext && ext.calificacion !== undefined && ext.calificacion !== null && ext.calificacion !== '') {
    const calificacion = Number(ext.calificacion);
    return { ...base, total: calificacion * 10, externa: { calificacion } };
  }

  const total = tareas.pts + participacion.pts + asistencia.pts + uniformes.pts + examen.pts;
  return { ...base, total };
}

// Promedio SIN redondear, en escala de 100 (se conserva para la vista
// "Hasta hoy" y otros cálculos internos).
export function calcularCuatrimestre(resultadosPorParcial) {
  return ['p1', 'p2', 'final'].reduce(
    (s, p) => s + (resultadosPorParcial[p]?.total || 0) * PESO_CUATRIMESTRE[p],
    0
  );
}

// Calificación del cuatrimestre según la regla del docente: se promedian
// Parcial 1 y Parcial 2 YA REDONDEADOS, ese resultado se promedia con el
// Examen Final (también redondeado), y al final se redondea con la misma
// regla. Escala de 10.
export function calcularCuatrimestreRedondeado(resultadosPorParcial, redondeos) {
  const v = p => valorParaPromediar(resultadosPorParcial[p].calif);
  const promedio = ((v('p1') + v('p2')) / 2 + v('final')) / 2;
  const bloquesPendientes = ['p1', 'p2', 'final'].filter(p => resultadosPorParcial[p].calif.pendiente);
  const calif = redondearCalificacion(promedio, (redondeos || {}).cuatrimestre);
  return { promedio, calif, bloquesPendientes };
}

// Lista de calificaciones de un alumno que caen en la zona .51-.59, ya sea
// pendientes o ya decididas. Un bloque sin nada capturado no se pregunta, y
// el cuatrimestre solo se pregunta cuando el Examen Final ya tiene algo y
// los tres bloques ya están decididos.
export function zonaDeDecision(resultadosPorParcial, redondeos) {
  const items = [];
  ['p1', 'p2', 'final'].forEach(p => {
    const r = resultadosPorParcial[p];
    if (r.total > 0 && r.calif.regla === 'docente') items.push({ clave: p, calif: r.calif });
  });
  const cuatri = calcularCuatrimestreRedondeado(resultadosPorParcial, redondeos);
  if (resultadosPorParcial.final.total > 0 && cuatri.bloquesPendientes.length === 0 && cuatri.calif.regla === 'docente') {
    items.push({ clave: 'cuatrimestre', calif: cuatri.calif });
  }
  return items;
}

// Desglose de asistencia por fecha (para el historial del alumno y el panel).
const MES_AS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const DIA_AS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
const fAs = f => { if (!f) return '—'; const [y, m, d] = f.split('-').map(Number); return `${DIA_AS[new Date(y, m - 1, d).getDay()]} ${d} ${MES_AS[m - 1]}`; };
export const ETQ_ASIS = { presente: 'Asistió', retardo: 'Retardo', justificado: 'Falta justificada', falta: 'Falta' };
export function textoAsistencia(a) {
  const n = Math.round((a.presentes || 0) * 100) / 100;
  const fal = (a.lista || []).filter(r => r.estado === 'falta').length, ret = (a.lista || []).filter(r => r.estado === 'retardo').length;
  return a.total ? `${(a.lista || []).length - fal} de ${a.total} clases${fal ? ` · ${fal} falta${fal === 1 ? '' : 's'}` : ''}${ret ? ` · ${ret} retardo${ret === 1 ? '' : 's'}` : ''}${a.perdida ? ' · con una falta se pierde la asistencia del Final' : ''}` : 'sin listas tomadas';
}
export function asistenciaHTML(a) {
  const L = a.lista || [];
  if (!L.length) return '<p class="empty-inline">Sin listas de asistencia tomadas en este bloque.</p>';
  const col = { presente: '#2E7D4F', retardo: '#B7791F', justificado: '#2F6FD1', falta: '#C0392B' };
  return `<ul class="lista-asis" style="list-style:none;padding:0;margin:4px 0;display:grid;gap:2px">${L.map(r => `<li style="display:flex;justify-content:space-between;gap:8px"><span>${fAs(r.fecha)}</span><b style="color:${col[r.estado] || 'inherit'}">${ETQ_ASIS[r.estado] || r.estado}</b></li>`).join('')}</ul>
    <p class="field-hint" style="margin:4px 0 0">Tres retardos equivalen a una falta. La falta justificada no descuenta.</p>`;
}
