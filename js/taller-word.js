// taller-word.js — Word del ensayo «Pienso, luego investigo» (Entrega 1, Entrega 2 y Entrega final).
// Lo usan el alumno (taller.js) y el docente (admin.js), para que el documento salga idéntico.
import { descargarAPA } from "./apa-word.js?v=2026102708";

export const TITULOS = {
  intro: 'Introducción',
  1: 'Tema y pregunta de investigación', 2: 'Tipo de conocimiento que quiero producir', 3: 'Ubicación en la clasificación de las ciencias',
  4: 'Paradigma de la investigación', 5: 'Hipótesis o supuesto y falsabilidad', 6: 'Paradigma dominante y anomalías',
  7: 'Obstáculos epistemológicos y sesgos', 8: 'Método y su adecuación al objeto de estudio', 9: 'Diálogo con saberes no científicos',
  10: 'Rigor de la investigación', 11: 'Neuromitos y creencias sin evidencia', 12: 'Interés que guía la investigación',
  13: 'Una objeción a mi método y mi respuesta', 14: 'Tesis provisional', 15: 'Barreras y desigualdades',
  16: 'Dilemas éticos', 17: 'Relación con la Nueva Escuela Mexicana', 18: 'Conclusión: ¿mi investigación es ciencia?',
};
export const ENTREGAS = {
  entrega1: { titulo: 'primera parte del ensayo', archivo: 'preguntas_1_a_6', minRefs: 3, boton: 'la primera parte del ensayo (preguntas 1 a 6)' },
  entrega2: { titulo: 'borrador completo del ensayo', archivo: 'preguntas_1_a_14', minRefs: 6, boton: 'el borrador completo (preguntas 1 a 14)' },
  entregaFinal: { titulo: 'ensayo final', archivo: 'ensayo_final', minRefs: 8, minArticulos: 2, minPal: 2500, intro: true, boton: 'el ensayo final completo' },
};
// El ensayo final organizado en apartados (etapa «Mi ensayo completo»): las 18 respuestas en orden, agrupadas.
export const APARTADOS = [
  { id: 'a', titulo: 'El problema de investigación', nums: [1, 2], puente: 'Toda investigación comienza con una inquietud que nace de la práctica. En este apartado presento mi tema, mi pregunta y el tipo de conocimiento que busco producir.' },
  { id: 'b', titulo: 'Fundamentos epistemológicos de mi investigación', nums: [3, 4, 5, 6], puente: 'Una vez planteado el problema, conviene ubicar mi investigación en el mapa de las ciencias y explicar desde qué paradigma la pienso.' },
  { id: 'c', titulo: 'El método y la vigilancia epistemológica', nums: [7, 8, 9, 10, 11], puente: 'Definida mi postura, el siguiente paso es decidir cómo investigar y qué cuidados tomar para que mis propias ideas no sesguen los resultados.' },
  { id: 'd', titulo: 'Mi investigación frente a la crítica', nums: [12, 13, 14, 15], puente: 'Ningún método está libre de objeciones. En este apartado reviso el interés que guía mi trabajo, respondo a sus críticas y planteo una tesis provisional.' },
  { id: 'e', titulo: 'Ética y pertinencia', nums: [16, 17], puente: 'Investigar con personas implica responsabilidades. Aquí explico los dilemas éticos de mi estudio y su relación con la Nueva Escuela Mexicana.' },
  { id: 'f', titulo: 'Conclusión: ¿mi investigación es ciencia?', nums: [18], puente: '' },
];
const enApartados = (T, ent) => ent === 'entregaFinal' && (T.ensayo || {}).modo !== 'preguntas';
export const palabras = t => (String(t || '').trim().match(/\S+/g) || []).length;
export const numsDe = (D, ent) => D.preguntas.filter(p => p.entrega === ent).map(p => p.n);
export const hastaDe = (D, ent) => Math.max(...numsDe(D, ent));
export const tieneCita = t => /\([^()]*\d{4}[^()]*\)/.test(t || '');
// Un artículo académico en APA lleva revista con volumen(número), páginas o DOI.
export const esArticulo = r => /doi\.org|doi:|\b\d+\s*\(\d+\)\s*,\s*\d+|\be\d{4,}\b/i.test(String(r || '').replace(/\*/g, ''));
export const slugArchivo = n => String(n || '').trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9\s-]/g, '').replace(/\s+/g, '-');

// Normaliza para comparar apellidos sin acentos ni mayúsculas.
const sinAcento = t => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
// Autores que cita el borrador de la brújula (pregunta 4): también deben aparecer como referencias sugeridas.
function idsBrujula(LAB, T) {
  const pf = T && T.brujula && T.brujula.clave && LAB.brujula ? LAB.brujula.perfiles[T.brujula.clave] : null; if (!pf) return [];
  return pf.autores.flatMap(txt => { const ap = sinAcento(txt.replace(/\(.*$/, '')).split(/\s+y\s+/).map(x => x.trim().split(/\s+/)[0]);
    const a = LAB.autores.find(x => ap.includes(sinAcento(x.nombre).split(/\s+/).slice(-1)[0]) || ap.some(w => sinAcento(x.nombre).split(/\s+/).includes(w)) || ap.includes(x.id)); return a ? [a.id] : []; });
}
export function refsSugeridas(D, LAB, hasta, T) {
  const ids = [...new Set([...D.preguntas.filter(p => p.n <= hasta).flatMap(p => p.autores), ...(hasta >= 4 ? idsBrujula(LAB, T) : [])])];
  // Obras que cita el borrador de la brújula y no están en el compendio (Hernández Sampieri y Mendoza, Elliott).
  const cl = T && T.brujula && T.brujula.clave, pf = cl && LAB.brujula ? LAB.brujula.perfiles[cl] : null;
  const bru = hasta >= 4 && pf ? (pf.refs || []).map((r, i) => ({ id: `bru-${cl}-${i}`, apa: r.apa })) : [];
  return [...ids.flatMap(id => ((LAB.autores.find(a => a.id === id) || {}).refs || []).map((r, i) => ({ id: `${id}-${i}`, apa: r.apa }))), ...bru];
}
// Texto que escribió el alumno hasta esa pregunta (respuestas, introducción y párrafos de enlace): sirve para saber a quién cita.
const textoHasta = (T, D, hasta) => [T.intro || '', ...Object.values((T.ensayo || {}).puentes || {}), ...D.preguntas.filter(p => p.n <= hasta).map(p => (T.respuestas || {})[p.n] || '')].join('\n');
const autorDeRef = apa => palabrasAutor(String(apa).replace(/\*/g, '').split('(')[0]);
const aniosDeRef = apa => String(apa).match(/\b(1[5-9]|20)\d{2}\b/g) || [];
// Lista para marcar: las obras de los autores de las preguntas y de la brújula, más las de cualquier autor del compendio
// que el alumno cite en su texto (antes, si citaba a un autor de otra pregunta o de otro paradigma, su obra no aparecía).
export function refsParaMarcar(T, D, LAB, hasta) {
  const sug = refsSugeridas(D, LAB, hasta, T), ya = new Set(sug.map(r => r.id));
  const cit = citasDe(textoHasta(T, D, hasta)).map(c => palabrasAutor(c.quien));
  const extra = (LAB.autores || []).flatMap(a => (a.refs || []).map((r, i) => ({ id: `${a.id}-${i}`, apa: r.apa })))
    .filter(r => !ya.has(r.id) && (w => w.length && cit.some(c => c.some(x => w.includes(x))))(autorDeRef(r.apa)));
  return [...sug, ...extra];
}
// Obras del compendio que el alumno cita (mismo autor y mismo año) pero todavía no ha marcado.
export function refsCitadasSinMarcar(T, D, LAB, hasta) {
  const S = new Set((T.refs || {}).sel || []), cit = citasDe(textoHasta(T, D, hasta));
  return refsParaMarcar(T, D, LAB, hasta).filter(r => !S.has(r.id) && cit.some(c => {
    const w = palabrasAutor(c.quien), an = c.anio.match(/\d{4}/g) || [], ap = autorDeRef(r.apa), ys = aniosDeRef(r.apa);
    return w.some(x => ap.includes(x)) && an.some(y => ys.includes(y)); }));
}
// «Otras referencias»: una por renglón. Si pegaron varias en el mismo renglón, se separan donde empieza otra
// («. Apellido, N. (año)»), para que cada obra cuente y se revise por separado.
export function partirRefs(texto) {
  const INI = /(?<=[.)\]]|\bhttps?:\/\/\S+)\s+(?=(?:[A-ZÁÉÍÓÚÑ][\wáéíóúñü'-]+\s+){0,3}[A-ZÁÉÍÓÚÑ][\wáéíóúñü'-]+,\s+(?:[A-ZÁÉÍÓÚÑ]\.\s?(?:-?[A-ZÁÉÍÓÚÑ]\.\s?)*)[^()]{0,120}?\(\s*(?:\d{4}|s\.\s?f\.))/g;
  return String(texto || '').split('\n').flatMap(l => l.split(INI)).map(x => x.trim()).filter(Boolean);
}
export function refsElegidas(T, D, LAB, hasta) {
  const refs = T.refs || {}, S = new Set(refs.sel || []);
  const todas = [...refsParaMarcar(T, D, LAB, hasta).filter(r => S.has(r.id)).map(r => r.apa), ...partirRefs(refs.otras)];
  // La lista de referencias es una sola para las tres entregas. En la Entrega 1 y la 2 solo van las obras citadas
  // hasta esa pregunta: las que el alumno usa en preguntas posteriores no deben salir como «no citadas».
  return hasta >= Math.max(...D.preguntas.map(p => p.n)) ? todas : citadasEn(todas, D.preguntas.filter(p => p.n <= hasta).map(p => (T.respuestas || {})[p.n] || '').join('\n'));
}
// Las referencias de la lista cuyo autor aparece citado en el texto (con alguno de sus años, si la cita lo trae).
function citadasEn(refs, texto) {
  const citas = citasDe(texto), todo = sinAcento(texto);
  return refs.filter(r => { const t = String(r).replace(/\*/g, ''), pri = palabrasAutor(t.split('(')[0])[0]; if (!pri) return true;
    const anios = t.match(/\b(1[5-9]|20)\d{2}\b/g) || [], deEl = citas.filter(c => palabrasAutor(c.quien).includes(pri));
    if (deEl.length) return deEl.some(c => { const an = c.anio.match(/\d{4}/g) || []; return !an.length || !anios.length || an.some(y => anios.includes(y)); });
    return new RegExp(`\\b${pri}\\b`).test(todo); });
}
// Lo que entra al Word de cada entrega.
export function textosDe(T, D, ent) {
  const hasta = hastaDe(D, ent), r = T.respuestas || {};
  const pu = (T.ensayo || {}).puentes || {};
  return [...(ENTREGAS[ent].intro ? [['intro', T.intro || '']] : []), ...D.preguntas.filter(p => p.n <= hasta).flatMap(p => {
    const ap = enApartados(T, ent) ? APARTADOS.find(a => a.nums[0] === p.n && (pu[a.id] || '').trim()) : null;
    return [...(ap ? [['enlace ' + ap.id, pu[ap.id]]] : []), [p.n, r[p.n] || '']]; })];
}
// Huella del texto entregado: si cambia después de entregar, el docente lo ve.
export function huella(T, D, ent) {
  const s = textosDe(T, D, ent).map(([, t]) => String(t).replace(/\s+/g, ' ').trim()).join('|') + '|' + JSON.stringify(T.refs || {}) + (ent === 'entregaFinal' && T.ensayo ? '|' + (T.ensayo.titulo || '') + '|' + (T.ensayo.modo || '') : '');
  let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } return h.toString(36);
}
export function estadoEntrega(T, D, ent) {
  const e = (T.entregado || {})[ent]; if (!e) return { entregada: false };
  return { entregada: true, t: e.t, modificada: e.huella !== huella(T, D, ent) };
}
// Qué parte de un texto viene de la respuesta base que propone la plataforma (secuencias de 5 palabras iguales).
const normal = t => String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').match(/[a-zñ0-9]+/g) || [];
// «propios»: textos que escribió el alumno (su tema, su pregunta, sus objetivos…). Si la respuesta base los repite,
// esas frases son suyas y no cuentan como texto de la plataforma.
export function porcentajePlataforma(texto, base, propios = '') {
  const w = normal(texto), b = normal(base); if (!w.length || b.length < 5) return 0;
  const pr = normal(propios), P = new Set(); for (let i = 0; i + 5 <= pr.length; i++) P.add(pr.slice(i, i + 5).join(' '));
  const G = new Set(); for (let i = 0; i + 5 <= b.length; i++) { const k = b.slice(i, i + 5).join(' '); if (!P.has(k)) G.add(k); }
  const marca = new Array(w.length).fill(false);
  for (let i = 0; i + 5 <= w.length; i++) if (G.has(w.slice(i, i + 5).join(' '))) for (let j = i; j < i + 5; j++) marca[j] = true;
  return Math.round(100 * marca.filter(Boolean).length / w.length);
}

// Secciones del Word: con las preguntas como subtítulos (entregas 1 y 2) o, en el ensayo final, por apartados.
export function seccionesWord(T, D, ent) {
  const par = t => String(t || '').split(/\n+/).map(x => x.trim()).filter(Boolean);
  if (!enApartados(T, ent)) return textosDe(T, D, ent).map(([n, t]) => ({ titulo: n === 'intro' ? TITULOS.intro : `${n}. ${TITULOS[n]}`, parrafos: par(t) }));
  const r = T.respuestas || {}, pu = (T.ensayo || {}).puentes || {};
  return [{ titulo: TITULOS.intro, parrafos: par(T.intro) },
    ...APARTADOS.map(a => ({ titulo: a.titulo, parrafos: [...par(pu[a.id]), ...a.nums.flatMap(n => par(r[n]))] }))];
}
export async function wordTaller(T, D, LAB, ent, nombre, { soloBlob = false } = {}) {
  const E = ENTREGAS[ent], hasta = hastaDe(D, ent), refs = refsElegidas(T, D, LAB, hasta);
  return descargarAPA({
    titulo: ent === 'entregaFinal' && (T.ensayo || {}).titulo && T.ensayo.titulo.trim() ? T.ensayo.titulo.trim() : `Pienso, luego investigo: ${E.titulo}`,
    autor: nombre || '',
    programa: 'Licenciatura en Pedagogía', institucion: 'ITES René Descartes',
    curso: 'Epistemología y Pedagogía', docente: 'Mtro. Jesús Rodríguez García',
    secciones: seccionesWord(T, D, ent),
    referencias: refs.length ? refs : ['Agrega aquí tus referencias en APA 7, en orden alfabético y con sangría francesa.'],
    archivo: `Pienso_luego_investigo_${E.archivo}_${slugArchivo(nombre || 'borrador')}`,
    soloBlob,
  });
}

// ---- Revisión de citas: autores citados en el texto que no están en Referencias, y referencias que no se citan.
const NO_AUTOR = new Set(['esta', 'este', 'esto', 'estos', 'estas', 'segun', 'como', 'para', 'desde', 'aunque', 'pregunta', 'tema', 'obra', 'original', 'mi', 'la', 'el', 'los', 'las', 'en', 'con', 'que', 'trad', 'ed']);
const palabrasAutor = t => sinAcento(t).replace(/et al\.?/g, ' ').split(/[^a-zñü'-]+/).filter(w => w.length >= 3 && !NO_AUTOR.has(w) && w !== 'y');
export function citasDe(texto) {
  const t = String(texto || ''), out = [], ANIO = '(\\d{4}(?:\\/\\d{4})?|s\\.\\s?f\\.)';
  // Narrativa: Apellido (2004) · Apellido y Apellido (1987) · Apellido et al. (2014)
  const N = new RegExp(`((?:[A-ZÁÉÍÓÚÑ][\\wáéíóúñü'-]+)(?:\\s+(?:[A-ZÁÉÍÓÚÑ][\\wáéíóúñü'-]+|y|de|del|van|von|et al\\.))*)\\s*\\(${ANIO}`, 'g');
  let m; while ((m = N.exec(t))) out.push({ quien: m[1].trim(), anio: m[2] });
  // Parentética: (Apellido, 2004) · (A, 2000; B y C, 2001)
  const P = /\(([^()]*\d{4}[^()]*)\)/g;
  while ((m = P.exec(t))) m[1].split(';').forEach(seg => { const k = seg.match(new RegExp(`^\\s*([^,]+?),\\s*${ANIO}`)); if (k) out.push({ quien: k[1].trim(), anio: k[2] }); });
  // «Según Dilthey (1949)», «Como Weber (1973)»: la palabra de enlace con mayúscula no es parte del nombre.
  const ENLACE = new Set([...NO_AUTOR, 'asi', 'tambien', 'ademas', 'incluso', 'luego', 'pues', 'por', 'sin', 'sobre', 'tal', 'ya', 'retomando', 'siguiendo', 'autores', 'autor']);
  out.forEach(c => { const w = c.quien.split(/\s+/); while (w.length > 1 && ENLACE.has(sinAcento(w[0]).replace(/[^a-zñ]/g, ''))) w.shift(); c.quien = w.join(' '); });
  return out.filter(c => palabrasAutor(c.quien).length);
}
export function revisarCitas(textos, refs) {
  const autoresRef = refs.map(r => { const t = String(r).replace(/\*/g, ''); return { r, ap: palabrasAutor(t.split('(')[0]), anios: t.match(/\b(1[5-9]|20)\d{2}\b/g) || [] }; });
  const citas = citasDe(textos.join('\n')), vistos = new Set(), sinRef = [];
  citas.forEach(c => {
    const w = palabrasAutor(c.quien), an = (c.anio.match(/\d{4}/g) || []), mismos = autoresRef.filter(a => w.some(x => a.ap.includes(x)));
    // Si no hay año (s. f.) basta el apellido; si hay año, debe coincidir con el de alguna de sus referencias.
    const ok = mismos.some(a => !an.length || an.some(y => a.anios.includes(y)));
    if (!ok) { const k = c.quien + ' (' + c.anio + ')' + (mismos.length ? ' —el año no coincide con tu referencia—' : ''); if (!vistos.has(k)) { vistos.add(k); sinRef.push(k); } }
  });
  const todo = sinAcento(textos.join(' '));
  // Una referencia está citada si su autor aparece citado con alguno de sus años (o, si no tiene año, si se menciona el apellido).
  const sinCitar = autoresRef.filter(a => { const pri = a.ap[0]; if (!pri) return false;
    const deEl = citas.filter(c => palabrasAutor(c.quien).includes(pri));
    if (deEl.length) return !deEl.some(c => { const an = c.anio.match(/\d{4}/g) || []; return !an.length || !a.anios.length || an.some(y => a.anios.includes(y)); });
    return !new RegExp(`\\b${pri}\\b`).test(todo); })
    .map(a => { const t = String(a.r).replace(/\*/g, ''); return t.split('(')[0].trim().replace(/,$/, '') + (t.match(/\((\d{4})/) ? ` (${t.match(/\((\d{4})/)[1]})` : ''); });
  // En la lista de referencias va un solo año (el de la edición que se leyó) y al final «(Obra original publicada en…)».
  const dobleAnio = refs.filter(r => /\(\s*\d{4}\s*\/\s*\d{4}\s*\)/.test(String(r))).map(r => String(r).replace(/\*/g, '').split(')')[0] + ')');
  // La misma obra dos veces (mismo apellido y mismo título).
  const clave = r => sinAcento(String(r).replace(/\*/g, '')).replace(/\(.*?\)/g, ' ').replace(/[^a-zñ ]/g, ' ').split(/\s+/).filter(w => w.length > 3).slice(0, 3).join(' ');
  const vistas = new Map(), repetidas = [];
  refs.forEach(r => { const k = clave(r); if (!k) return; if (vistas.has(k)) repetidas.push(String(r).replace(/\*/g, '').split('(')[0].trim().replace(/,$/, '')); else vistas.set(k, r); });
  return { sinRef, sinCitar, dobleAnio, repetidas };
}
